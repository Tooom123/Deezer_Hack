"""Le lecteur côté serveur : il décide quoi jouer et quand, en temps serveur.

- Les clients (Scène, Radio) jouent les extraits à ``startAtServerTs`` (horloges synchronisées).
- Enchaînement calé sur le temps : la transition tombe sur une frontière de mesure (multiple de
  4 temps) de l'extrait en cours ; le premier temps du titre suivant est aligné dessus, son tempo
  est ajusté de ±4 % au maximum et le fondu dure 8 temps.
- Le choix du titre est délégué au DJ (``recommender``) ; à défaut, un choix simple dans le pool.
"""

from __future__ import annotations

import random
from collections.abc import Awaitable, Callable
from typing import TYPE_CHECKING, Any

import structlog

from .. import protocol as P
from ..adapters.catalog_base import Track
from .catalog import catalog
from .clock import now_ms
from .timeline import Playing, Timeline, mask_track_info

if TYPE_CHECKING:
    from ..party import Party

log = structlog.get_logger("player")

FADE_BEATS = 8
MAX_RATE_DEV = 0.04
PRELOAD_S = 7.0  # on annonce le titre suivant 7 s avant la transition
START_DELAY_MS = 2500

Picker = Callable[[], Awaitable[tuple[Track, str] | None]]


MAX_BANNED_RETRIES = 4

BAN_QUERY = """query Ban($trackId: String!) {
  track(trackId: $trackId) {
    isBannedFromRecommendation
    contributors(roles: [MAIN]) { edges { node { ... on Artist { isBannedFromRecommendation } } } }
  }
}"""
_ban_cache: dict[int, bool] = {}


async def is_banned(track_id: int) -> bool:
    """Titre ou artiste principal banni des recommandations (compte Deezer de la Scène).

    Sans compte connecté ou en cas d'erreur : non banni (la soirée continue). Résultat en cache.
    """
    if track_id in _ban_cache:
        return _ban_cache[track_id]
    from ..deezer_auth import DeezerError, deezer_auth

    try:
        data = await deezer_auth().party_query(BAN_QUERY, {"trackId": str(track_id)})
    except DeezerError:
        return False
    if data is None:
        return False
    track = data.get("track") or {}
    edges = (track.get("contributors") or {}).get("edges") or []
    banned = bool(track.get("isBannedFromRecommendation")) or any(
        bool(((e or {}).get("node") or {}).get("isBannedFromRecommendation")) for e in edges
    )
    _ban_cache[track_id] = banned
    return banned


def match_rate(cur_bpm: float, next_bpm: float) -> float:
    """Vitesse du titre entrant pour approcher le tempo en cours, bornée à ±4 %.

    Les rapports double/moitié sont ramenés au même ordre de grandeur. Au-delà de ±4 %, on ne
    touche à rien (un écart de tempo trop grand s'entend davantage qu'il ne s'efface).
    """
    if cur_bpm <= 0 or next_bpm <= 0:
        return 1.0
    ratio = cur_bpm / next_bpm
    for k in (2.0, 0.5):
        if abs(ratio * (1 / k) - 1) < abs(ratio - 1):
            ratio /= k
    return ratio if abs(ratio - 1) <= MAX_RATE_DEV else 1.0


def transition_time(playing: Playing, earliest_ms: float, bars: int = 1) -> float:
    """Heure serveur de la première frontière de ``bars`` mesures après ``earliest_ms``."""
    period_ms = playing.track.beat_period * 1000.0 / playing.rate
    first_ms = playing.start_ts + playing.track.first_beat * 1000.0 / playing.rate
    step = period_ms * 4 * bars
    if earliest_ms <= first_ms:
        return first_ms
    k = -(-(earliest_ms - first_ms) // step)  # plafond
    return first_ms + k * step


class Player:
    def __init__(self, party: Party) -> None:
        self.party = party
        self.timeline: Timeline = party.services["timeline"]
        self.picker: Picker | None = None
        self.transition_ts: float | None = None
        self.loaded_for: int | None = None
        self.paused = False
        self.volume = 1.0
        self.skip_requested = False
        # titre demandé par un invité (« mets du PNL ») : joué juste après le titre en cours
        self.requested: tuple[Track, str] | None = None
        self._rng = random.Random(party.code)

    # -------------------------------------------------------------- choix
    async def default_pick(self) -> tuple[Track, str] | None:
        cat = catalog()
        played = (
            {p.track.id for p in self.timeline.played}
            | ({self.timeline.current.track.id} if self.timeline.current else set())
            | self.timeline.excluded
        )
        hated = {g.hated_id for g in self.party.guests.values() if g.hated_id}
        artists: list[int] = []
        for g in self.party.active_guests():
            artists.extend(g.liked_ids)
        pool: list[Track] = []
        for aid in dict.fromkeys(artists):
            pool.extend(await cat.top_tracks(aid, limit=10))
        if len(pool) < 5:
            pool.extend(t for t in cat.all_tracks() if t.artist_id not in hated)
        pool = [t for t in pool if t.id not in played and t.artist_id not in hated]
        if not pool:
            return None
        analyzed = [
            t for t in pool if cat.db.features.get(t.id, None) and cat.db.features[t.id].analyzed
        ]
        choice = self._rng.choice(analyzed or pool)
        return choice, "au hasard dans les goûts de la salle"

    async def _pick_once(self) -> tuple[Track, str] | None:
        if self.requested is not None:
            wanted = self.requested
            self.requested = None
            return wanted
        if self.picker is not None:
            try:
                got = await self.picker()
                if got is not None:
                    return got
            except Exception:
                log.exception("player.picker_failed")
        return await self.default_pick()

    async def pick(self) -> tuple[Track, str] | None:
        """Titre suivant, en écartant ceux que Deezer a bannis des recommandations du compte."""
        for _ in range(MAX_BANNED_RETRIES):
            got = await self._pick_once()
            if got is None:
                return None
            if not await is_banned(got[0].id):
                return got
            self.timeline.excluded.add(got[0].id)
            self.party.log(
                "player", f"« {got[0].title} » écarté : banni des recommandations Deezer"
            )
        return await self._pick_once()

    # ---------------------------------------------------------- transitions
    async def _prepare(
        self, start_hint_ms: float, fade_beats: int = FADE_BEATS, offset_ms: int = 0
    ) -> None:
        catalog().maybe_reload()
        got = await self.pick()
        if got is None:
            return
        track, reason = got
        fresh = await catalog().track(track.id, fresh=True)
        info = catalog().track_info(fresh or track)
        cur = self.timeline.current
        if cur is None:
            rate = 1.0
            start = start_hint_ms
            fade_ms = 600
        else:
            rate = match_rate(cur.track.bpm / 1.0 * cur.rate, info.bpm)
            tr = transition_time(cur, start_hint_ms)
            # le premier temps du titre entrant tombe sur la frontière de mesure
            start = tr - info.first_beat * 1000.0 / rate
            fade_ms = int(fade_beats * cur.track.beat_period * 1000.0 / cur.rate)
        if offset_ms > 0:
            # départ en cours de titre (blind test) : la durée restante raccourcit d'autant
            offset_ms = min(offset_ms, max(0, info.duration_ms - 30_000))
            info = info.model_copy(update={"duration_ms": info.duration_ms - offset_ms})
        nxt = Playing(track=info, start_ts=int(start), rate=rate, reason=reason)
        self.timeline.next = nxt
        self.transition_ts = start + info.first_beat * 1000.0 / rate if cur else start
        self.loaded_for = cur.track.id if cur else None
        wire_track = mask_track_info(info) if self.party.mode == "blindtest" else info
        wire_reason = None if self.party.mode == "blindtest" else reason
        await self.party.broadcast(
            "player.load",
            P.PlayerLoad(
                track=wire_track,
                start_at_server_ts=int(start),
                fade_ms=fade_ms,
                rate=round(rate, 4),
                offset_ms=int(offset_ms),
                reason=wire_reason,
            ),
        )
        await self.party.bus.publish("player.next", {"track_id": info.id, "reason": reason})

    async def _switch(self, switch_ts: int | None = None) -> None:
        self.skip_requested = False
        nxt = self.timeline.next
        if nxt is None:
            return
        prev = self.timeline.current
        if prev is not None:
            self.timeline.played.append(prev)
            await self.party.bus.publish(
                "track.ended",
                {
                    "track_id": prev.track.id,
                    "u_mean": (sum(prev.u_samples) / len(prev.u_samples))
                    if prev.u_samples
                    else None,
                },
            )
        self.timeline.current = nxt
        self.timeline.record_grid(
            float(switch_ts if switch_ts is not None else now_ms()), nxt.grid()
        )
        self.timeline.next = None
        self.transition_ts = None
        await self.party.broadcast(
            "player.play",
            P.PlayerPlay(track_id=nxt.track.id, start_at_server_ts=nxt.start_ts, rate=nxt.rate),
        )
        self.party.log("player", f"▶ {nxt.track.title} — {nxt.track.artist} ({nxt.reason})")
        await self.party.bus.publish(
            "track.started", {"track_id": nxt.track.id, "reason": nxt.reason}
        )

    async def skip(self, fade_beats: int = 4, offset_ms: int = 0) -> None:
        """Passe au titre suivant à la prochaine mesure, en fondu (régie, blind test)."""
        if self.timeline.current is None:
            return
        self.timeline.next = None
        await self._prepare(now_ms() + 1200, fade_beats=fade_beats, offset_ms=offset_ms)

    def request_next(self, guest_id: str | None = None) -> bool:
        """Demande d'un invité (« passe », veto) : jamais de coupure en pleine soirée.

        Le titre en cours va jusqu'au bout, puis la transition habituelle enchaîne. Plusieurs
        demandes (spam) ne changent rien : une seule est retenue. Renvoie True si c'est nouveau.
        """
        if self.timeline.current is None or self.skip_requested:
            return False
        self.skip_requested = True
        self.party.log("player", "Titre suivant demandé : il arrive à la fin de ce titre")
        return True

    async def request_track(self, track: Track, who: str) -> None:
        """Un invité demande un titre : il passe juste après le titre en cours, sans couper."""
        self.requested = (track, f"demandé par {who}")
        if self.timeline.current is None:
            await self._prepare(now_ms() + 800)
            return
        # le suivant déjà préparé est remplacé par la demande, au même moment de transition
        if self.timeline.next is not None and self.transition_ts is not None:
            self.timeline.next = None
            await self._prepare(self.transition_ts)
        else:
            self.request_next()

    async def on_tick(self, ts: int) -> None:
        tl = self.timeline
        if self.paused:
            return
        if tl.current is None:
            if tl.next is None and any(g.public.onboarded for g in self.party.active_guests()):
                await self._prepare(ts + START_DELAY_MS)
            elif tl.next is not None and ts >= tl.next.start_ts:
                await self._switch(ts)
            return
        cur = tl.current
        if tl.next is None and ts >= cur.end_ts - (
            PRELOAD_S * 1000 + cur.track.beat_period * FADE_BEATS * 1000
        ):
            # transition au plus tard une phrase avant la fin de l'extrait
            fade_ms = FADE_BEATS * cur.track.beat_period * 1000 / cur.rate
            await self._prepare(cur.end_ts - fade_ms - 400)
        elif tl.next is not None and self.transition_ts is not None and ts >= self.transition_ts:
            await self._switch(ts)
        elif tl.next is None and ts > cur.end_ts:
            # filet de sécurité : rien n'a été préparé à temps
            await self._prepare(ts + 300)


def attach(party: Party) -> None:
    player = Player(party)
    party.services["player"] = player
    party.on_tick(player.on_tick)

    async def on_console(evt: dict[str, Any]) -> None:
        cmd = evt.get("cmd")
        args: dict[str, Any] = dict(evt.get("args") or {})
        if cmd == "track.skip":
            await player.skip()
        elif cmd == "track.force":
            tid = int(args.get("trackId", 0))
            offset = int(args.get("offsetMs", 0) or 0)
            try:
                t = await catalog().track(tid)
            except Exception:  # API Deezer injoignable : le catalogue local suffit
                t = None
            t = t or catalog().db.tracks.get(tid)
            if t:
                reason = "choisi à la régie"

                async def forced() -> tuple[Track, str] | None:
                    return t, reason

                prev = player.picker
                player.picker = forced
                try:
                    await player.skip(
                        fade_beats=4, offset_ms=offset
                    ) if player.timeline.current else await player._prepare(
                        now_ms() + 800, offset_ms=offset
                    )
                finally:
                    player.picker = prev

    party.bus.subscribe("console.command", on_console)
