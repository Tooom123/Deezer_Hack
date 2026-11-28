"""Ingestion des capteurs : mouvement (20 Hz, lots de 5 Hz) et pouls (bpm + RR).

Le pouls n'est gardé qu'en mémoire, le temps de la soirée (aucune donnée de santé stockée).
"""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass, field
from typing import TYPE_CHECKING

import numpy as np

from .. import protocol as P

if TYPE_CHECKING:
    from ..party import Client, Party

MOTION_KEEP_S = 30.0
HR_KEEP_S = 120.0


@dataclass
class GuestSensors:
    # (ts_ms, x, y, z)
    motion: deque[tuple[float, float, float, float]] = field(
        default_factory=lambda: deque(maxlen=int(MOTION_KEEP_S * 25))
    )
    gravity: bool = False
    # (ts_ms, bpm)
    hr: deque[tuple[float, float]] = field(default_factory=lambda: deque(maxlen=int(HR_KEEP_S * 4)))
    hr_source: str = "none"
    last_motion_ts: float = 0.0
    last_hr_ts: float = 0.0
    # ligne de base du mouvement (RMS médian), mise à jour par le service signal
    motion_baseline: float | None = None
    rms_history: deque[float] = field(default_factory=lambda: deque(maxlen=240))

    def motion_array(self, since_ts: float) -> np.ndarray:
        """Échantillons récents sous forme (n, 4) : ts, x, y, z."""
        if not self.motion:
            return np.empty((0, 4))
        arr = np.asarray(self.motion, dtype=float)
        return arr[arr[:, 0] >= since_ts]

    def hr_array(self, since_ts: float) -> np.ndarray:
        if not self.hr:
            return np.empty((0, 2))
        arr = np.asarray(self.hr, dtype=float)
        return arr[arr[:, 0] >= since_ts]


class SensorStore:
    def __init__(self) -> None:
        self.guests: dict[str, GuestSensors] = {}

    def get(self, guest_id: str) -> GuestSensors:
        s = self.guests.get(guest_id)
        if s is None:
            s = self.guests[guest_id] = GuestSensors()
        return s

    def drop(self, guest_id: str) -> None:
        self.guests.pop(guest_id, None)

    def add_motion(
        self, guest_id: str, samples: list[tuple[float, float, float, float]], gravity: bool
    ) -> None:
        s = self.get(guest_id)
        s.gravity = gravity
        last = s.motion[-1][0] if s.motion else -1.0
        for row in samples:
            if row[0] > last:  # on ignore les doublons et les retours en arrière
                s.motion.append((float(row[0]), float(row[1]), float(row[2]), float(row[3])))
                last = row[0]
        if s.motion:
            s.last_motion_ts = s.motion[-1][0]

    def add_hr(self, guest_id: str, ts: float, bpm: float, source: str) -> None:
        if not 30 <= bpm <= 230:
            return
        s = self.get(guest_id)
        s.hr.append((float(ts), float(bpm)))
        s.hr_source = source
        s.last_hr_ts = ts


def attach(party: Party) -> None:
    store = SensorStore()
    party.sensors = store

    async def on_motion(client: Client | None, _t: str, data: P.Msg) -> None:
        assert isinstance(data, P.SensorMotion)
        if client and client.guest_id:
            store.add_motion(client.guest_id, data.samples, data.gravity)

    async def on_hr(client: Client | None, _t: str, data: P.Msg) -> None:
        assert isinstance(data, P.SensorHr)
        if client and client.guest_id and party.flags.get("hr", True):
            store.add_hr(client.guest_id, data.ts, data.bpm, data.source)
            g = party.guests.get(client.guest_id)
            if g:
                g.last_hr = data.bpm

    async def on_status(client: Client | None, _t: str, data: P.Msg) -> None:
        assert isinstance(data, P.SensorStatus)
        g = party.guests.get(client.guest_id or "") if client else None
        if g is None:
            return
        g.public.sensors = data.sensors
        await party.update_guest(g)
        bits = [
            "mouvement" if data.sensors.motion else None,
            f"pouls ({data.sensors.hr_source})" if data.sensors.hr else None,
            "micro" if data.sensors.mic else None,
        ]
        on = ", ".join(b for b in bits if b) or "aucun capteur"
        party.log("sensors", f"{g.name} : {on}")

    async def on_left(evt: dict[str, object]) -> None:
        store.drop(str(evt.get("guest_id", "")))

    party.on("sensor.motion", on_motion)
    party.on("sensor.hr", on_hr)
    party.on("sensor.status", on_status)
    party.bus.subscribe("guest.left", on_left)
