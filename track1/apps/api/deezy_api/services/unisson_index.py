"""Indice Unisson : combine mouvement (0,55), pouls (0,30) et voix de la salle (0,15).

Pondération renormalisée selon les signaux disponibles, lissage EMA τ = 3 s, affichage 0–100.
Un indice par invité (sa contribution à la synchronie) alimente les Deezy et le décrochage.
"""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass
from statistics import median
from typing import TYPE_CHECKING

import numpy as np

from .. import protocol as P
from . import signal as S

if TYPE_CHECKING:
    from ..party import Client, Party
    from .timeline import Timeline

VOICE_WINDOW_MS = 3000
STALE_MOTION_MS = 2500
HR_SPAN_MS = 90_000


@dataclass
class HistoryPoint:
    ts: int
    u: float
    m: float | None
    h: float | None
    v: float | None
    track_id: int | None


def r3(x: float | None) -> float | None:
    return None if x is None else round(x, 3)


class UnissonEngine:
    def __init__(self, party: Party) -> None:
        self.party = party
        self.u: float = 0.0  # 0..1, lissé
        self.m: float | None = None
        self.h: float | None = None
        self.v: float | None = None
        self.h_warming = False
        self.speech_ratio: float | None = None
        self.chorus: float | None = None
        self.per_guest: dict[str, P.GuestTick] = {}
        self._guest_u: dict[str, float] = {}
        self._last_ts: int | None = None
        self.voice: deque[tuple[int, float, float, float]] = deque(maxlen=200)
        self.history: list[HistoryPoint] = []
        self._last_hist_ts = 0

    # ------------------------------------------------------------- voix
    def add_voice(self, ts: int, level: float, speech_ratio: float, chorus: float) -> None:
        self.voice.append(
            (
                ts,
                float(np.clip(level, 0, 1)),
                float(np.clip(speech_ratio, 0, 1)),
                float(np.clip(chorus, 0, 1)),
            )
        )

    def _voice_score(self, now: int) -> float | None:
        recent = [v for v in self.voice if now - v[0] <= VOICE_WINDOW_MS]
        if not recent:
            self.speech_ratio = None
            self.chorus = None
            return None
        level = float(np.mean([r[1] for r in recent]))
        self.speech_ratio = float(np.mean([r[2] for r in recent]))
        self.chorus = float(np.mean([r[3] for r in recent]))
        # Parler entre soi n'est pas chanter ensemble : seul le chœur fait monter V.
        return float(np.clip(0.3 * level * (1 - 0.6 * self.speech_ratio) + 0.7 * self.chorus, 0, 1))

    # ------------------------------------------------------------- calcul
    def compute(self, now: int) -> None:
        party = self.party
        tl: Timeline = party.services["timeline"]
        grid = tl.grid()
        min_period = tl.min_period_since(float(now) - S.SYNC_WINDOW_S * 1000.0)
        store = party.sensors
        dropout = party.services.get("dropout")
        envs: dict[str, S.Arr] = {}
        plvs: dict[str, float] = {}
        energies: dict[str, float] = {}
        hr_series: dict[str, S.Arr] = {}
        guests = [
            g for g in party.guests.values() if g.public.connected and g.public.kind != "radio"
        ]

        for g in guests:
            gs = store.guests.get(g.id)
            if gs is None:
                continue
            if gs.motion and now - gs.last_motion_ts < STALE_MOTION_MS:
                arr = gs.motion_array(now - (S.SYNC_WINDOW_S + 0.5) * 1000)
                mf = S.motion_features(
                    arr,
                    gs.gravity,
                    float(now),
                    grid,
                    phase_fn=tl.phase_at,
                    period_fn=tl.period_at,
                    min_period=min_period,
                )
                if mf is not None:
                    envs[g.id] = mf.envelope
                    if mf.plv is not None:
                        plvs[g.id] = mf.plv
                    if mf.energy_raw > 0.05:
                        gs.rms_history.append(mf.energy_raw)
                    if len(gs.rms_history) >= 8:
                        gs.motion_baseline = float(median(gs.rms_history))
                    energies[g.id] = S.normalized_energy(mf.energy_raw, gs.motion_baseline)
            if gs.hr and party.flags.get("hr", True):
                hr_series[g.id] = gs.hr_array(now - HR_SPAN_MS)

        sync, per_sync = S.group_sync(envs)
        plv_mean = float(np.mean(list(plvs.values()))) if plvs else None
        self.m = S.motion_score(sync, plv_mean)
        self.h, per_h, self.h_warming = S.hr_sync(hr_series, float(now))
        self.v = self._voice_score(now)
        raw = S.combine(self.m, self.h, self.v)

        dt = 0.25 if self._last_ts is None else max(0.05, (now - self._last_ts) / 1000.0)
        self._last_ts = now
        alpha = S.ema_alpha(dt)
        target = raw if raw is not None else 0.0
        if raw is None:
            alpha *= 0.3  # sans signal, l'indice redescend doucement
        self.u += alpha * (target - self.u)

        per: dict[str, P.GuestTick] = {}
        for g in guests:
            gm = S.motion_score(per_sync.get(g.id), plvs.get(g.id))
            graw = S.combine(gm, per_h.get(g.id), None)
            prev = self._guest_u.get(g.id, 0.0)
            gu = prev + alpha * ((graw if graw is not None else 0.0) - prev)
            self._guest_u[g.id] = gu
            last_bpm = (
                store.guests[g.id].hr[-1][1]
                if g.id in store.guests and store.guests[g.id].hr
                else None
            )
            per[g.id] = P.GuestTick(
                u=round(gu * 100, 1),
                energy=round(energies.get(g.id, 0.0), 3),
                sync=round(per_sync[g.id], 3) if g.id in per_sync else None,
                plv=round(plvs[g.id], 3) if g.id in plvs else None,
                bpm=round(last_bpm) if last_bpm else None,
                dropped=bool(dropout and dropout.is_dropped(g.id)),
                engagement=round(energies.get(g.id, 0.0), 3),
            )
        self.per_guest = per

        if tl.current is not None:
            tl.current.u_samples.append(self.u)
        if now - self._last_hist_ts >= 1000:
            self._last_hist_ts = now
            self.history.append(
                HistoryPoint(
                    now,
                    round(self.u * 100, 1),
                    self.m,
                    self.h,
                    self.v,
                    tl.current.track.id if tl.current else None,
                )
            )

    def u100(self) -> float:
        return round(self.u * 100, 1)

    def build_tick(self, ts: int) -> P.StateTick:
        return P.StateTick(
            ts=ts,
            u=self.u100(),
            m=r3(self.m),
            h=r3(self.h),
            v=r3(self.v),
            h_warming=self.h_warming,
            per_guest=self.per_guest,
            speech_ratio=r3(self.speech_ratio),
            chorus=r3(self.chorus),
        )


def attach(party: Party) -> None:
    eng = UnissonEngine(party)
    party.services["unisson"] = eng

    async def on_tick(ts: int) -> None:
        eng.compute(ts)

    async def on_stage_audio(_client: Client | None, _t: str, data: P.Msg) -> None:
        assert isinstance(data, P.StageAudio)
        eng.add_voice(int(data.ts), data.level, data.speech_ratio, data.chorus)

    party.on_tick(on_tick)
    party.on("stage.audio", on_stage_audio)
    party.tick_builder = eng.build_tick
