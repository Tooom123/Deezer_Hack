"""DJ synchronie : choix du morceau suivant par moindre misère + bandit LinUCB.

Règles (MASTER_PROMPT §7.1) :
- Affinité par invité via ``taste.affinity`` (1,0 aimé · 0,7 similaire · 0,4 genre · exclu détesté).
- Score de groupe = minimum des affinités (« moindre misère »), départage par la moyenne.
- Bandit contextuel LinUCB à 6 variables avec a priori littérature (tempo soutenu, frontières
  de sections et répétitions favorisent la synchronie). Récompense = indice moyen sur le titre.
- Score final = α·indice prédit + β·affinité min − γ·|énergie − cible| − pénalité répétition + bonus.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

import numpy as np

from ..adapters.catalog_base import Track
from . import taste
from .catalog import catalog
from .clock import now_ms

if TYPE_CHECKING:
    from ..party import Guest, Party
    from .player import Player
    from .timeline import Timeline

DIM = 6
ALPHA_U = 0.55
BETA_AFF = 0.35
GAMMA_ENERGY = 0.30
UCB_EXPLORE = 0.18
# A priori littérature : [biais, tempo_rapide, énergie, frontières_sections, répétitions, affinité]
PRIOR_WEIGHTS = np.array([0.38, 0.14, 0.12, 0.12, 0.14, 0.10], dtype=np.float64)


FLAIR_FEATURES: dict[int, tuple[str, str]] = {
    1: ("tempo", "ce soir, les tempos rapides vous font bouger ensemble"),
    2: ("energy", "ce soir, les morceaux énergiques font monter l'ambiance"),
    3: ("sections", "ce soir, les refrains marqués vous synchronisent"),
    4: ("repetition", "ce soir, les refrains entêtants vous font bouger ensemble"),
    5: ("affinity", "ce soir, vos classiques communs réunissent toute la salle"),
}


class LinUCB:
    """Le Flair : bandit contextuel linéaire avec a priori informé par la littérature."""

    def __init__(self, dim: int = DIM, lam: float = 2.0, explore: float = UCB_EXPLORE) -> None:
        self.dim = dim
        self.explore = explore
        self.A = np.eye(dim, dtype=np.float64) * lam
        self.b = PRIOR_WEIGHTS[:dim].copy() * lam
        self.updates = 0

    def weights(self) -> np.ndarray:
        return np.asarray(np.linalg.inv(self.A) @ self.b, dtype=np.float64)

    def predict(self, x: np.ndarray) -> tuple[float, float]:
        """Retourne ``(mean, ucb)`` bornés dans [0, 1]."""
        A_inv = np.linalg.inv(self.A)
        theta = A_inv @ self.b
        mean = float(np.dot(theta, x))
        bonus = self.explore * float(np.sqrt(max(0.0, float(x @ A_inv @ x))))
        return float(np.clip(mean, 0.0, 1.0)), float(np.clip(mean + bonus, 0.0, 1.0))

    def update(self, x: np.ndarray, reward: float) -> None:
        r = float(np.clip(reward, 0.0, 1.0))
        self.A = self.A + np.outer(x, x)
        self.b = self.b + r * x
        self.updates += 1


FlairBandit = LinUCB
FLAIR_SWITCH_MARGIN = 0.02


def group_affinity(
    guests: list[Guest], artist_id: int, artist_genre: str | None
) -> tuple[float, float] | None:
    """Retourne ``(min_affinity, mean_affinity)`` ou ``None`` si un invité déteste l'artiste."""
    if not guests:
        return 0.5, 0.5
    vals: list[float] = []
    for g in guests:
        a = taste.affinity(g, artist_id, artist_genre)
        if a is None:
            return None
        vals.append(a)
    return min(vals), sum(vals) / len(vals)


class Recommender:
    def __init__(self, party: Party) -> None:
        self.party = party
        self.bandit = LinUCB()
        self._contexts: dict[int, np.ndarray] = {}
        self.dedication_targets: list[dict[str, Any]] = []
        self._flair_idx: int | None = None

    def add_dedication(self, to_name: str, artist_ids: list[int] | None = None) -> None:
        self.dedication_targets.append({"to": to_name, "artist_ids": set(artist_ids or [])})

    def _features(self, track: Track, aff_min: float) -> np.ndarray:
        cat = catalog()
        feat = cat.db.features.get(track.id)
        bpm = feat.bpm if feat and feat.bpm > 0 else (track.bpm or 120.0)
        energy = feat.energy if feat else 0.55
        sec_count = len(feat.sections) if feat else 3
        repetition = feat.repetition if feat else 0.45
        bpm_norm = float(np.clip((bpm - 75.0) / 75.0, 0.0, 1.0))
        sec_norm = float(np.clip(sec_count / 8.0, 0.0, 1.0))
        return np.array(
            [1.0, bpm_norm, float(energy), sec_norm, float(repetition), float(aff_min)],
            dtype=np.float64,
        )

    def _candidates(self, guests: list[Guest]) -> list[Track]:
        cat = catalog()
        tl: Timeline = self.party.services["timeline"]
        played = {p.track.id for p in tl.played} | tl.excluded
        if tl.current is not None:
            played.add(tl.current.track.id)
        if tl.next is not None:
            played.add(tl.next.track.id)

        liked_or_rel: set[int] = set()
        for g in guests:
            liked_or_rel.update(g.liked_ids)
            liked_or_rel.update(g.related_ids)

        all_tracks = [t for t in cat.all_tracks() if t.id not in played]
        in_pool = [t for t in all_tracks if t.artist_id in liked_or_rel]
        # Si le pool d'artistes aimés est riche, on le privilégie, tout en gardant des découvertes.
        if len(in_pool) >= 12:
            return in_pool
        return in_pool + [t for t in all_tracks if t.artist_id not in liked_or_rel][:80]

    async def pick(self) -> tuple[Track, str] | None:
        cat = catalog()
        guests = self.party.active_guests()
        cands = self._candidates(guests)
        if not cands:
            return None

        curve = self.party.services.get("party_curve")
        target_energy = float(curve.target_energy) if curve is not None else 0.55
        phase = str(curve.phase) if curve is not None else "montee"

        tl: Timeline = self.party.services["timeline"]
        recent_artists = [p.track.artist_id for p in tl.played[-3:]]
        if tl.current is not None:
            recent_artists.append(tl.current.track.artist_id)

        dropout = self.party.services.get("dropout")
        now = now_ms()
        rescue_gid = dropout.next_rescue_guest(now) if dropout is not None else None
        rescue_guest = self.party.guests.get(rescue_gid) if rescue_gid else None

        dedication = self.dedication_targets[0] if self.dedication_targets else None

        best_track: Track | None = None
        best_score = -1e9
        best_ctx: np.ndarray | None = None
        best_reason = ""
        used_rescue = False
        used_dedication = False

        for t in cands:
            artist = cat.db.artists.get(t.artist_id)
            genre = artist.genre if artist else None
            ga = group_affinity(guests, t.artist_id, genre)
            if ga is None:
                continue  # exclu : détesté par au moins un invité
            aff_min, aff_mean = ga
            ctx = self._features(t, aff_min)
            pred_mean, pred_ucb = self.bandit.predict(ctx)
            energy = float(ctx[2])

            repeat_pen = 0.35 if t.artist_id in recent_artists else 0.0
            bonus = 0.0
            is_rescue = False
            is_dedic = False

            if rescue_guest is not None:
                ra = taste.affinity(rescue_guest, t.artist_id, genre)
                if ra is not None and ra >= taste.AFFINITY_RELATED:
                    bonus += 0.45 if ra >= taste.AFFINITY_LIKED else 0.25
                    is_rescue = True

            if dedication is not None and (
                not dedication["artist_ids"] or t.artist_id in dedication["artist_ids"]
            ):
                bonus += 0.4
                is_dedic = True

            score = (
                ALPHA_U * pred_ucb
                + BETA_AFF * aff_min
                + 0.08 * aff_mean
                - GAMMA_ENERGY * abs(energy - target_energy)
                - repeat_pen
                + bonus
            )

            if score > best_score:
                best_score = score
                best_track = t
                best_ctx = ctx
                used_rescue = is_rescue
                used_dedication = is_dedic
                bpm = round(cat.db.features[t.id].bpm if t.id in cat.db.features else t.bpm or 120)
                if is_rescue and rescue_guest is not None:
                    best_reason = f"rattrapage pour {rescue_guest.name} · {bpm} BPM"
                elif is_dedic and dedication is not None:
                    best_reason = f"dédicace pour {dedication['to']} · {bpm} BPM"
                elif self.party.ambiance == "apero":
                    best_reason = f"mode apéro · {bpm} BPM"
                else:
                    phase_lbl = {
                        "echauffement": "échauffement",
                        "montee": "montée",
                        "pic": "pic de soirée",
                        "redescente": "redescente",
                    }.get(phase, phase)
                    best_reason = f"{phase_lbl} · {bpm} BPM · Flair {round(pred_mean * 100)}"

        if best_track is None:
            return None
        if best_ctx is not None:
            self._contexts[best_track.id] = best_ctx
        if used_rescue and rescue_guest is not None and dropout is not None:
            dropout.mark_rescued(rescue_guest.id, now, best_track.title)
            await self.party.bus.publish(
                "dropout.rescue",
                {
                    "guest_id": rescue_guest.id,
                    "name": rescue_guest.name,
                    "track_id": best_track.id,
                    "title": best_track.title,
                },
            )
        if used_dedication and self.dedication_targets:
            self.dedication_targets.pop(0)
        return best_track, best_reason

    def flair_insight(self) -> tuple[str, str]:
        """Retourne ``(clé_feature, phrase_FR)`` décrivant ce que le Flair a appris ce soir."""
        if self.bandit.updates == 0:
            return (
                "warmup",
                "Le Flair de Deezy : j'écoute la salle pour apprendre ce qui vous fait bouger ensemble",
            )
        theta = self.bandit.weights()
        deltas = theta[1:] - PRIOR_WEIGHTS[1 : self.bandit.dim]
        best_rel = (
            int(np.argmax(deltas)) if float(np.max(deltas)) > 1e-4 else int(np.argmax(theta[1:]))
        )
        # Hystérésis : on garde la phrase affichée tant qu'un autre critère ne la dépasse pas
        # nettement, sinon l'encart change à chaque titre et devient illisible.
        cur = self._flair_idx
        if (
            cur is not None
            and best_rel != cur
            and deltas[best_rel] < deltas[cur] + FLAIR_SWITCH_MARGIN
        ):
            best_rel = cur
        self._flair_idx = best_rel
        key, phrase = FLAIR_FEATURES[best_rel + 1]
        return key, f"Le Flair de Deezy : {phrase}"

    def flair_summary(self) -> str:
        return self.flair_insight()[1]

    def record_reward(self, track_id: int, u_mean: float | None) -> bool:
        if u_mean is None:
            return False
        ctx = self._contexts.pop(track_id, None)
        if ctx is not None:
            self.bandit.update(ctx, u_mean)
            return True
        return False


def attach(party: Party) -> None:
    rec = Recommender(party)
    party.services["recommender"] = rec
    player: Player | None = party.services.get("player")
    if player is not None:
        player.picker = rec.pick

    def decorate_tick(tick: Any) -> None:
        tick.flair = rec.flair_summary()

    party.decorate_tick(decorate_tick)

    spoken: dict[str, str | None] = {"feature": None}

    async def on_track_ended(evt: dict[str, Any]) -> None:
        tid = evt.get("track_id")
        u_mean = evt.get("u_mean")
        if isinstance(tid, int) and rec.record_reward(
            tid, float(u_mean) if u_mean is not None else None
        ):
            feature, text = rec.flair_insight()
            party.log("flair", text)
            changed = feature != spoken["feature"]
            spoken["feature"] = feature
            await party.bus.publish(
                "flair.insight",
                {
                    "text": text,
                    "feature": feature,
                    "updates": rec.bandit.updates,
                    "changed": changed,
                },
            )
            # Le DJ ne le dit que lorsque le Flair change d'avis (pas à chaque titre).
            dj = party.services.get("dj_voice")
            if changed and dj is not None and party.mode == "party" and party.lang == "fr":
                phrase = text.split(" : ", 1)[-1]
                await dj.say("generic", text=f"Mon flair me dit que {phrase} !", priority=1)

    party.bus.subscribe("track.ended", on_track_ended)
