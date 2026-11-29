"""Service Replay « My Deezer Night » : collecte les moments forts et génère le bilan."""

from __future__ import annotations

import json
import secrets
from collections import defaultdict
from dataclasses import dataclass
from typing import Any

from .. import protocol as P
from ..party import Party
from ..settings import CACHE_DIR
from .clock import now_ms

REPLAYS_DIR = CACHE_DIR / "replays"


@dataclass
class _TrackStat:
    track: P.TrackInfo
    started_at: int
    u_sum: float = 0.0
    chorus_sum: float = 0.0
    samples: int = 0
    peak_u: float = 0.0
    peak_ts: int = 0


class ReplayService:
    def __init__(self, party: Party) -> None:
        self.party = party
        self.tracks: list[_TrackStat] = []
        self._current: _TrackStat | None = None
        self.curve: list[dict[str, Any]] = []
        self.guest_sync_sum: dict[str, float] = defaultdict(float)
        self.guest_sync_n: dict[str, int] = defaultdict(int)
        self.guest_energy_sum: dict[str, float] = defaultdict(float)
        self.guest_energy_n: dict[str, int] = defaultdict(int)
        # énergie de chaque invité par titre : (somme, échantillons, pic, instant du pic)
        self.guest_track: dict[tuple[str, int], list[float]] = {}
        self.peak_u: float = 0.0
        self.peak_ts: int = party.created_at
        self.peak_chorus: float = 0.0
        self.peak_chorus_ts: int = party.created_at
        self.peak_chorus_track: P.TrackInfo | None = None
        self.last_replay_id: str | None = None

    def on_tick(self, tick: P.StateTick) -> None:
        ts = now_ms()
        u = float(tick.u)
        if u > self.peak_u:
            self.peak_u = u
            self.peak_ts = ts

        # Suivi par morceau via la Timeline (source de vérité du titre courant)
        tl = self.party.services.get("timeline")
        playing = getattr(tl, "current", None)
        cur_track: P.TrackInfo | None = getattr(playing, "track", None)

        # Échantillonnage courbe (~1 point toutes les 2 s max) avec titre en cours
        if not self.curve or ts - int(self.curve[-1]["ts"]) >= 2000:
            self.curve.append(
                {
                    "ts": ts,
                    "u": round(u, 1),
                    "ambiance": tick.ambiance,
                    "trackId": cur_track.id if cur_track else None,
                    "trackTitle": cur_track.title if cur_track else None,
                    "artist": cur_track.artist if cur_track else None,
                }
            )
            if len(self.curve) > 120:
                self.curve = self.curve[::2]

        chorus_val = float(tick.v or 0.0)
        if cur_track is not None and chorus_val > self.peak_chorus:
            self.peak_chorus = chorus_val
            self.peak_chorus_ts = ts
            self.peak_chorus_track = cur_track

        if cur_track is not None:
            if self._current is None or self._current.track.id != cur_track.id:
                self._current = _TrackStat(track=cur_track, started_at=ts, peak_u=u, peak_ts=ts)
                self.tracks.append(self._current)
            st = self._current
            st.u_sum += u
            st.chorus_sum += chorus_val
            st.samples += 1
            if u >= st.peak_u:
                st.peak_u = u
                st.peak_ts = ts

        # Suivi du plus dans le rythme et du plus énergique
        for gid, pg in tick.per_guest.items():
            if not pg.dropped and pg.sync is not None:
                self.guest_sync_sum[gid] += float(pg.sync)
                self.guest_sync_n[gid] += 1
            if not pg.dropped:
                self.guest_energy_sum[gid] += float(pg.energy)
                self.guest_energy_n[gid] += 1
                if cur_track is not None:
                    e = float(pg.energy)
                    acc = self.guest_track.setdefault((gid, cur_track.id), [0.0, 0.0, 0.0, 0.0])
                    acc[0] += e
                    acc[1] += 1
                    if e > acc[2]:
                        acc[2], acc[3] = e, float(ts)

    def guest_context(self, gid: str, limit: int = 3) -> dict[str, Any]:
        """Ce que la soirée transmet au compte Deezer de l'invité : ses titres et son décollage."""
        by_id = {st.track.id: st.track for st in self.tracks}
        rows = [
            (tid, acc[0] / acc[1], acc[2], int(acc[3]))
            for (g, tid), acc in self.guest_track.items()
            if g == gid and acc[1] >= 2 and tid in by_id
        ]
        rows.sort(key=lambda r: r[1], reverse=True)

        def info(tid: int) -> dict[str, Any]:
            t = by_id[tid]
            return {
                "trackId": t.id,
                "title": t.title,
                "artist": t.artist,
                "cover": t.cover,
                "coverProxy": f"/api/cover/{t.id}",
            }

        top = [{**info(tid), "energy": round(100.0 * avg)} for tid, avg, _p, _ts in rows[:limit]]
        takeoff = None
        if rows:
            tid, _avg, peak, peak_ts = max(rows, key=lambda r: r[2])
            takeoff = {**info(tid), "energy": round(100.0 * peak), "ts": peak_ts}
        return {"topTracks": top, "takeoff": takeoff}

    def top_genres(self, limit: int = 3) -> list[dict[str, Any]]:
        """Top des genres, pondérés par le temps réellement joué (échantillons de la soirée)."""
        from .catalog import catalog

        cat = catalog()
        weights: dict[str, float] = defaultdict(float)
        for st in self.tracks:
            genre = cat._known_genre(st.track.artist_id) or cat.seed_genres.get(
                st.track.artist.lower()
            )
            if genre:
                weights[genre.lower()] += max(1, st.samples)
        total = sum(weights.values())
        if not total:
            return []
        ranked = sorted(weights.items(), key=lambda kv: kv[1], reverse=True)[:limit]
        return [
            {"genre": g, "label": genre_label(g), "share": round(100.0 * w / total)}
            for g, w in ranked
        ]

    def podium(self, limit: int = 3) -> list[dict[str, Any]]:
        """Les invités les plus impliqués : synchro avec le groupe et mouvement, à parts égales."""
        rows: list[dict[str, Any]] = []
        for g in self.party.guests.values():
            sync = (
                100.0 * self.guest_sync_sum[g.id] / self.guest_sync_n[g.id]
                if self.guest_sync_n.get(g.id)
                else None
            )
            energy = (
                100.0 * self.guest_energy_sum[g.id] / self.guest_energy_n[g.id]
                if self.guest_energy_n.get(g.id)
                else None
            )
            parts = [v for v in (sync, energy) if v is not None]
            if not parts:
                continue
            rows.append(
                {
                    "guestId": g.id,
                    "name": g.name,
                    "score": round(sum(parts) / len(parts)),
                    "_exact": sum(parts) / len(parts),
                    "sync": round(sync) if sync is not None else None,
                    "energy": round(energy) if energy is not None else None,
                    "primary": g.public.deezy.primary if g.public.deezy else "#A238FF",
                    "shape": g.public.deezy.shape if g.public.deezy else "bulle",
                    "character": g.public.deezy.character if g.public.deezy else None,
                    "dna": g.public.deezy.model_dump(by_alias=True) if g.public.deezy else None,
                }
            )
        rows.sort(key=lambda r: r["_exact"], reverse=True)  # égalités affichées : score exact
        for i, r in enumerate(rows[:limit], 1):
            r["rank"] = i
        for r in rows:
            r.pop("_exact", None)
        return rows[:limit]

    def build_summary(self, replay_id: str | None = None) -> dict[str, Any]:
        rid = replay_id or self.last_replay_id or f"{self.party.code}-{secrets.token_hex(3)}"
        self.last_replay_id = rid
        data = self.summarize(rid)
        save_replay(rid, data)
        return data

    def summarize(self, rid: str) -> dict[str, Any]:
        """Calcule le bilan sans l'écrire sur disque (page d'une soirée en cours)."""
        # Top 5 moments (par pic d'Unisson sur les titres joués)
        ranked = sorted(self.tracks, key=lambda t: t.peak_u, reverse=True)
        top_moments = [
            {
                "trackId": st.track.id,
                "title": st.track.title,
                "artist": st.track.artist,
                "cover": st.track.cover,
                "coverProxy": f"/api/cover/{st.track.id}",
                "peakUnisson": round(st.peak_u),
                "ts": st.peak_ts,
                "label": "Pic d'ambiance" if idx == 0 else f"Moment #{idx + 1}",
            }
            for idx, st in enumerate(ranked[:5])
        ]

        # Titre le plus chanté
        most_sung_stat = max(
            self.tracks,
            key=lambda st: (st.chorus_sum / st.samples) if st.samples else 0.0,
            default=None,
        )
        most_sung = (
            {
                "trackId": most_sung_stat.track.id,
                "title": most_sung_stat.track.title,
                "artist": most_sung_stat.track.artist,
                "cover": most_sung_stat.track.cover,
                "coverProxy": f"/api/cover/{most_sung_stat.track.id}",
                "score": round(
                    100.0 * (most_sung_stat.chorus_sum / max(1, most_sung_stat.samples))
                ),
            }
            if most_sung_stat
            else None
        )

        # Moment chorale (si la salle a vraiment chanté ensemble)
        chorus_moment = (
            {
                "trackId": self.peak_chorus_track.id,
                "title": self.peak_chorus_track.title,
                "artist": self.peak_chorus_track.artist,
                "cover": self.peak_chorus_track.cover,
                "coverProxy": f"/api/cover/{self.peak_chorus_track.id}",
                "score": round(100.0 * self.peak_chorus),
                "ts": self.peak_chorus_ts,
            }
            if self.peak_chorus_track is not None and self.peak_chorus >= 0.35
            else None
        )

        # Le plus dans le rythme
        best_rhythm: dict[str, Any] | None = None
        if self.guest_sync_n:
            best_gid = max(
                self.guest_sync_n,
                key=lambda g: self.guest_sync_sum[g] / max(1, self.guest_sync_n[g]),
            )
            g = self.party.guests.get(best_gid)
            if g:
                best_rhythm = {
                    "guestId": best_gid,
                    "name": g.name,
                    "sync": round(
                        100.0 * self.guest_sync_sum[best_gid] / max(1, self.guest_sync_n[best_gid])
                    ),
                }

        # Invité le plus énergique
        most_energetic: dict[str, Any] | None = None
        if self.guest_energy_n:
            top_e_gid = max(
                self.guest_energy_n,
                key=lambda g: self.guest_energy_sum[g] / max(1, self.guest_energy_n[g]),
            )
            eg = self.party.guests.get(top_e_gid)
            if eg:
                most_energetic = {
                    "guestId": top_e_gid,
                    "name": eg.name,
                    "energy": round(
                        100.0
                        * self.guest_energy_sum[top_e_gid]
                        / max(1, self.guest_energy_n[top_e_gid])
                    ),
                }

        # Vainqueur Blindé
        bt = self.party.services.get("blindtest")
        bt_win = bt.winner() if bt else None
        blindtest_winner = (
            {"guestId": bt_win.guest_id, "name": bt_win.name, "score": bt_win.score}
            if bt_win
            else None
        )

        # Playlist « Notre soirée »
        seen: set[int] = set()
        playlist: list[dict[str, Any]] = []
        for st in self.tracks:
            if st.track.id in seen:
                continue
            seen.add(st.track.id)
            avg_u = round(st.u_sum / max(1, st.samples))
            playlist.append(
                {
                    "id": st.track.id,
                    "title": st.track.title,
                    "artist": st.track.artist,
                    "cover": st.track.cover,
                    "coverProxy": f"/api/cover/{st.track.id}",
                    "avgUnisson": avg_u,
                    "deezerUrl": f"https://www.deezer.com/track/{st.track.id}",
                    "startedAt": st.started_at,
                }
            )

        top_genres = self.top_genres()
        podium = self.podium()

        # Récap DJ
        guest_count = len(self.party.guests)
        peak = round(self.peak_u)
        recap_parts = [
            f"Quelle soirée ! {guest_count} invité{'s' if guest_count > 1 else ''}, un pic d'ambiance à {peak}/100."
        ]
        if ranked:
            recap_parts.append(
                f"La piste a explosé sur « {ranked[0].track.title} » de {ranked[0].track.artist}."
            )
        if top_genres:
            recap_parts.append(
                f"Le son de la soirée : {top_genres[0]['label']} ({top_genres[0]['share']} %)."
            )
        if blindtest_winner:
            recap_parts.append(
                f"Bravo à {blindtest_winner['name']}, champion du Mode Blindé ({blindtest_winner['score']} pts) !"
            )
        elif best_rhythm:
            recap_parts.append(
                f"Mention spéciale à {best_rhythm['name']}, métronome de la soirée ({best_rhythm['sync']} % de synchro)."
            )

        memories = self.party.services.get("memories")
        data: dict[str, Any] = {
            "id": rid,
            "code": self.party.code,
            "hostName": self.party.host_name,
            "title": self.party.title,
            "lang": self.party.lang,
            "startedAt": self.party.created_at,
            "createdAt": now_ms(),
            "guestCount": guest_count,
            "guests": [
                {
                    "id": g.id,
                    "deezyId": g.public.deezy_id,
                    "kind": g.public.kind,
                    "name": g.name,
                    "primary": g.public.deezy.primary if g.public.deezy else "#A238FF",
                    "shape": g.public.deezy.shape if g.public.deezy else "bulle",
                    "character": g.public.deezy.character if g.public.deezy else None,
                    "dna": (g.public.deezy.model_dump(by_alias=True) if g.public.deezy else None),
                    "sync": (
                        round(100.0 * self.guest_sync_sum[g.id] / self.guest_sync_n[g.id])
                        if self.guest_sync_n.get(g.id)
                        else None
                    ),
                    "energy": (
                        round(100.0 * self.guest_energy_sum[g.id] / self.guest_energy_n[g.id])
                        if self.guest_energy_n.get(g.id)
                        else None
                    ),
                    "intent": g.public.intent,
                    **self.guest_context(g.id),
                }
                for g in self.party.guests.values()
            ],
            "peakUnisson": peak,
            "peakTs": self.peak_ts,
            "topMoments": top_moments,
            "mostSung": most_sung,
            "chorusMoment": chorus_moment,
            "bestRhythm": best_rhythm,
            "mostEnergetic": most_energetic,
            "blindtestWinner": blindtest_winner,
            "djRecap": " ".join(recap_parts),
            "playlist": playlist,
            "curve": self.curve,
            "topGenres": top_genres,
            "podium": podium,
            "nightId": memories.night_id if memories is not None else None,
            "reactions": memories.top_reactions() if memories is not None else [],
        }
        return data


GENRE_LABELS = {
    "pop": "Pop",
    "electro": "Électro",
    "rap": "Rap",
    "funk": "Funk",
    "chanson": "Chanson française",
    "rock": "Rock",
    "mpb": "MPB",
    "jazz": "Jazz",
    "rnb": "R&B",
    "reggaeton": "Reggaeton",
    "house": "House",
}


def genre_label(genre: str) -> str:
    return GENRE_LABELS.get(genre.lower(), genre.capitalize())


def save_replay(replay_id: str, data: dict[str, Any]) -> None:
    REPLAYS_DIR.mkdir(parents=True, exist_ok=True)
    path = REPLAYS_DIR / f"{replay_id}.json"
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def load_replay(replay_id: str) -> dict[str, Any] | None:
    path = REPLAYS_DIR / f"{replay_id}.json"
    if not path.exists():
        return None
    try:
        res: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
        return res
    except (OSError, json.JSONDecodeError):
        return None


def attach(party: Party) -> ReplayService:
    svc = ReplayService(party)
    party.services["replay"] = svc
    party.decorate_tick(svc.on_tick)

    async def on_bus_cmd(evt: dict[str, Any]) -> None:
        if evt.get("cmd") == "replay.build":
            summary = svc.build_summary()
            party.log("replay", f"Replay prêt : /replay/{summary['id']}")

    party.bus.subscribe("console.command", on_bus_cmd)
    return svc
