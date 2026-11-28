"""Ligne de temps musicale : titre en cours et grille de temps (temps serveur).

La lecture (enchaînements, fondus calés sur le temps) est pilotée par ``player.py`` ;
ce module expose la grille courante aux autres services (signal, simulateur, Deezy).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import TYPE_CHECKING

import numpy as np

from .. import protocol as P
from .signal import Arr, Grid

if TYPE_CHECKING:
    from ..party import Party

DEFAULT_BPM = 120.0


@dataclass
class Playing:
    track: P.TrackInfo
    start_ts: int  # heure serveur de la position 0 de l'extrait
    rate: float = 1.0
    reason: str | None = None
    u_samples: list[float] = field(default_factory=list)

    @property
    def end_ts(self) -> int:
        return self.start_ts + int(self.track.duration_ms / self.rate)

    def grid(self) -> Grid:
        return Grid(
            start_ms=float(self.start_ts),
            first_beat=self.track.first_beat / self.rate,
            period=self.track.beat_period / self.rate,
        )


class Timeline:
    def __init__(self, party: Party) -> None:
        self.party = party
        self.current: Playing | None = None
        self.next: Playing | None = None
        self.played: list[Playing] = []
        # Titres à ne jamais choisir (bannis des recommandations Deezer, indisponibles…)
        self.excluded: set[int] = set()
        self._idle_grid = Grid(
            start_ms=float(party.created_at), first_beat=0.0, period=60.0 / DEFAULT_BPM
        )
        # Historique des grilles actives : (ts_activation_ms, Grid) pour évaluer chaque pic
        # sur la grille qui était en vigueur à son instant exact (transitions sans chute de PLV).
        self._grid_history: list[tuple[float, Grid]] = [(float(party.created_at), self._idle_grid)]

    def record_grid(self, ts_ms: float, grid: Grid) -> None:
        """Enregistre le passage sur une nouvelle grille à l'instant serveur ``ts_ms``."""
        ts = float(ts_ms)
        if (
            self._grid_history
            and self._grid_history[-1][1] == grid
            and self._grid_history[-1][0] <= ts
        ):
            return
        # Garde l'historique strictement croissant en temps (robuste en temps simulé)
        self._grid_history = [(t, g) for t, g in self._grid_history if t < ts]
        self._grid_history.append((ts, grid))
        if len(self._grid_history) > 32:
            self._grid_history = self._grid_history[-32:]

    def grid(self) -> Grid:
        g = self.current.grid() if self.current else self._idle_grid
        if not self._grid_history or self._grid_history[-1][1] != g:
            ts = float(self.current.start_ts) if self.current else float(self.party.created_at)
            self.record_grid(ts, g)
        return g

    def grid_at(self, ts_ms: float) -> Grid:
        """Grille de temps qui était en vigueur à l'instant serveur ``ts_ms``."""
        self.grid()  # synchronise si ``current`` a été remplacé directement
        chosen = self._grid_history[0][1]
        for active_from, g in self._grid_history:
            if active_from <= ts_ms:
                chosen = g
            else:
                break
        return chosen

    def phase_at(self, t_ms: Arr) -> Arr:
        """Phase [0, 1) de chaque instant ``t_ms`` sur la grille en vigueur à cet instant."""
        if t_ms.size == 0:
            return np.empty(0, dtype=np.float64)
        self.grid()
        if len(self._grid_history) == 1:
            return self._grid_history[0][1].phase(t_ms)
        out = np.empty(t_ms.size, dtype=np.float64)
        for i, ts in enumerate(t_ms):
            g = self.grid_at(float(ts))
            out[i] = float(((float(ts) - g.start_ms) / 1000.0 - g.first_beat) / g.period % 1.0)
        return out

    def period_at(self, ts_ms: float) -> float:
        """Période de battement (s) en vigueur à l'instant serveur ``ts_ms``."""
        return self.grid_at(ts_ms).period

    def min_period_since(self, since_ms: float) -> float:
        """Plus petite période de battement active depuis ``since_ms`` (pour le lissage)."""
        self.grid()
        periods = [self.grid_at(since_ms).period]
        for active_from, g in self._grid_history:
            if active_from >= since_ms:
                periods.append(g.period)
        return min(periods)

    def position_ms(self, now_ms: int) -> int | None:
        if self.current is None:
            return None
        return max(0, int((now_ms - self.current.start_ts) * self.current.rate))

    def bpm(self) -> float:
        return round(60.0 / self.grid().period, 1)


def mask_track_info(info: P.TrackInfo) -> P.TrackInfo:
    """Masque titre, artiste et pochette pendant une manche de Mode Blindé."""
    return info.model_copy(
        update={
            "title": "Titre mystère",
            "artist": "Mode Blindé",
            "cover": None,
            "release_year": None,
        }
    )


def attach(party: Party) -> None:
    tl = Timeline(party)
    party.services["timeline"] = tl

    def deco(tick: P.StateTick) -> None:
        if tl.current:
            tick.track_id = tl.current.track.id
            tick.position_ms = tl.position_ms(tick.ts)

    party.decorate_tick(deco)

    def snap(s: P.StateSnapshot) -> None:
        hide = party.mode == "blindtest"
        if tl.current:
            s.track = mask_track_info(tl.current.track) if hide else tl.current.track
            s.track_start_ts = tl.current.start_ts
        if tl.next:
            s.next_track = mask_track_info(tl.next.track) if hide else tl.next.track
            s.queue_reason = None if hide else tl.next.reason

    party.on_snapshot(snap)
