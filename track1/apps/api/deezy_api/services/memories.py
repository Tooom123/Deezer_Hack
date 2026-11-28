"""Souvenirs de soirée : présence des invités, réactions, moments photo, archivage.

Relie une soirée (``Party``) à l'historique persistant (``memories_db``) :
- chaque invité réel qui a son Deezy est inscrit à la soirée (``night_id`` stable) ;
- les réactions emoji sont diffusées et comptées ;
- un « moment photo » est lancé au pic d'ambiance ou depuis la Console ;
- le bilan est sauvegardé régulièrement sous ``night_id``, puis clos à l'arrêt.
"""

from __future__ import annotations

import secrets
from collections import Counter
from typing import Any, Literal

import structlog

from .. import db
from .. import memories_db as mdb
from .. import protocol as P
from ..party import Client, Party
from .clock import now_ms

log = structlog.get_logger("memories")

PromptReason = Literal["peak", "console", "dj"]

PROMPT_MS = 60_000
# Après l'échéance, le moment reste connu quelques secondes : les photos envoyées sont « en retard »
PROMPT_GRACE_MS = 30_000
PEAK_U = 75.0
PEAK_HOLD_MS = 3_000
AUTOSAVE_MS = 60_000

PROMPT_LINES: dict[str, str] = {
    "fr": "Moment photo ! Sortez vos téléphones, vous avez une minute.",
    "pt": "Hora da foto! Peguem os celulares, vocês têm um minuto.",
}


class MemoriesService:
    def __init__(self, party: Party) -> None:
        self.party = party
        self.night_id = f"{party.code}-{secrets.token_hex(3)}"
        self.reactions: Counter[str] = Counter()
        self.prompt: P.PhotoPrompt | None = None
        self.last_dj_line: str | None = None
        self._known: dict[str, str] = {}  # deezy_id → prénom déjà inscrit
        self._night_saved = False
        self._peak_since: int | None = None
        self._last_prompt_ts = 0
        self._last_autosave = now_ms()

    # ------------------------------------------------------------ présence
    @property
    def has_night(self) -> bool:
        """Vrai dès qu'un invité réel est inscrit : la soirée existe dans l'historique."""
        return self._night_saved

    def _ensure_night(self) -> None:
        if self._night_saved:
            return
        mdb.save_night(
            mdb.Night(
                id=self.night_id,
                code=self.party.code,
                started_at=self.party.created_at,
                host_name=self.party.host_name,
            )
        )
        self._night_saved = True

    def record_guest(self, guest: P.GuestPublic) -> None:
        """Inscrit un invité réel (avec son Deezy) à la soirée, une seule fois par profil."""
        if guest.kind != "real" or not guest.deezy_id:
            return
        if self._known.get(guest.deezy_id) == guest.name:
            return
        self._ensure_night()
        created = mdb.add_attendance(self.night_id, guest.deezy_id, guest.id, guest.name, now_ms())
        self._known[guest.deezy_id] = guest.name
        if created:
            prof = db.get_profile(guest.deezy_id)
            if prof is not None:
                prof.parties += 1
                db.save_profile(prof)

    # ------------------------------------------------------------ contexte
    def context(self) -> dict[str, Any]:
        """Ce qui se passe à cet instant : titre en cours, Unisson, dernière réplique du DJ."""
        tl = self.party.services.get("timeline")
        playing = getattr(tl, "current", None)
        track: P.TrackInfo | None = getattr(playing, "track", None)
        tick = self.party.last_tick
        return {
            "track": (
                {
                    "id": track.id,
                    "title": track.title,
                    "artist": track.artist,
                    "cover": track.cover,
                }
                if track is not None
                else None
            ),
            "unisson": round(float(tick.u)) if tick is not None else None,
            "djLine": self.last_dj_line,
        }

    def top_reactions(self, limit: int = 6) -> list[dict[str, Any]]:
        return [{"emoji": e, "count": c} for e, c in self.reactions.most_common(limit)]

    # -------------------------------------------------------- moment photo
    @property
    def cooldown_ms(self) -> int:
        return 120_000 if self.party.settings.demo_mode else 300_000

    def active_prompt(self, ts: int | None = None) -> P.PhotoPrompt | None:
        now = ts if ts is not None else now_ms()
        if self.prompt is not None and now <= self.prompt.deadline_ts:
            return self.prompt
        return None

    def _has_phone(self) -> bool:
        return any(
            g.public.kind == "real" and g.public.connected for g in self.party.guests.values()
        )

    def _peak_reached(self, ts: int) -> bool:
        party = self.party
        tick = party.last_tick
        if (
            not party.flags.get("photo_moments", True)
            or party.mode != "party"
            or tick is None
            or self.prompt is not None
            or ts - self._last_prompt_ts < self.cooldown_ms
            or float(tick.u) < PEAK_U
            or not self._has_phone()
            or getattr(party.services.get("timeline"), "current", None) is None
        ):
            self._peak_since = None
            return False
        if self._peak_since is None:
            self._peak_since = ts
            return False
        return ts - self._peak_since >= PEAK_HOLD_MS

    async def start_prompt(self, reason: PromptReason) -> P.PhotoPrompt:
        now = now_ms()
        ctx = self.context()
        track: dict[str, Any] = ctx["track"] or {}
        prompt = P.PhotoPrompt(
            id="ph-" + secrets.token_hex(3),
            deadline_ts=now + PROMPT_MS,
            reason=reason,
            track_title=track.get("title"),
            artist=track.get("artist"),
            unisson=ctx["unisson"],
        )
        self.prompt = prompt
        self._last_prompt_ts = now
        self._peak_since = None
        await self.party.broadcast("photo.prompt", prompt)
        self.party.log(
            "photo", "Moment photo lancé" + (" au pic d'ambiance" if reason == "peak" else "")
        )
        await self.party.bus.publish(
            "dj.request",
            {
                "event": "photo_moment",
                "text": PROMPT_LINES.get(self.party.lang, PROMPT_LINES["fr"]),
                "priority": 2,
            },
        )
        return prompt

    async def announce_photo(
        self,
        card_id: str,
        author_id: str,
        name: str,
        url: str,
        late: bool,
        track_title: str | None,
    ) -> None:
        """Prévient la Scène et les téléphones qu'une photo vient d'entrer dans le Space."""
        guest = next(
            (g for g in self.party.guests.values() if g.public.deezy_id == author_id), None
        )
        await self.party.broadcast(
            "photo.added",
            P.PhotoAdded(
                card_id=card_id,
                night_id=self.night_id,
                guest_id=guest.id if guest else None,
                name=name,
                url=url,
                late=late,
                track_title=track_title,
            ),
        )
        self.party.log("photo", f"{name} a ajouté une photo au Space")

    # ------------------------------------------------------------ archivage
    def save_summary(self) -> dict[str, Any] | None:
        """Sauvegarde le bilan de la soirée sous son identifiant stable."""
        replay = self.party.services.get("replay")
        if replay is None:
            return None
        data: dict[str, Any] = replay.build_summary(replay_id=self.night_id)
        if self._night_saved:
            mdb.close_night(self.night_id, None, dict(self.reactions))
        return data

    def finalize(self, ended: bool) -> dict[str, Any] | None:
        data = self.save_summary()
        if self._night_saved and ended:
            mdb.close_night(self.night_id, now_ms(), dict(self.reactions))
        return data

    async def on_tick(self, ts: int) -> None:
        try:
            if self.prompt is not None and ts > self.prompt.deadline_ts + PROMPT_GRACE_MS:
                self.prompt = None
            if self._peak_reached(ts):
                await self.start_prompt("peak")
            if self._night_saved and ts - self._last_autosave >= AUTOSAVE_MS:
                self._last_autosave = ts
                self.save_summary()
        except Exception:  # les souvenirs ne doivent jamais bloquer le tick de la soirée
            log.exception("memories.tick_failed", code=self.party.code)


def attach(party: Party) -> MemoriesService:
    existing = party.services.get("memories")
    if isinstance(existing, MemoriesService):
        return existing
    svc = MemoriesService(party)
    party.services["memories"] = svc
    party.flags.setdefault("photo_moments", True)
    replay = party.services.get("replay")
    if replay is not None:
        replay.last_replay_id = svc.night_id

    async def on_reaction(client: Client | None, _t: str, data: P.Msg) -> None:
        assert isinstance(data, P.ReactionEmoji)
        guest = party.guests.get((client.guest_id if client else None) or "")
        emoji = data.emoji.strip()[:16]
        if guest is None or not emoji:
            return
        svc.reactions[emoji] += 1
        await party.broadcast(
            "reaction", P.Reaction(guest_id=guest.id, name=guest.name, emoji=emoji)
        )

    async def on_guest_out(evt: dict[str, Any]) -> None:
        guest = getattr(evt.get("data"), "guest", None)
        if isinstance(guest, P.GuestPublic):
            svc.record_guest(guest)

    async def on_caption(evt: dict[str, Any]) -> None:
        text = getattr(evt.get("data"), "text", None)
        if isinstance(text, str) and text:
            svc.last_dj_line = text

    async def on_console(evt: dict[str, Any]) -> None:
        cmd = evt.get("cmd")
        if cmd == "photo.prompt":
            await svc.start_prompt("console")
        elif cmd == "replay.build":
            svc.finalize(ended=False)
            await party.broadcast("replay.ready", P.ReplayReady(replay_id=svc.night_id))

    async def on_stopping(_evt: dict[str, Any]) -> None:
        if svc.has_night:
            svc.finalize(ended=True)

    def on_snapshot(snap: P.StateSnapshot) -> None:
        snap.party.night_id = svc.night_id
        snap.photo_prompt = svc.active_prompt()

    party.on("reaction.emoji", on_reaction)
    party.on_tick(svc.on_tick)
    party.on_snapshot(on_snapshot)
    party.bus.subscribe("out.guest.joined", on_guest_out)
    party.bus.subscribe("out.guest.updated", on_guest_out)
    party.bus.subscribe("out.dj.caption", on_caption)
    party.bus.subscribe("console.command", on_console)
    party.bus.subscribe("party.stopping", on_stopping)
    return svc
