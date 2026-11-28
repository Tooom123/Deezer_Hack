"""Horloge serveur et estimation de décalage façon NTP.

Le client envoie ``clock.ping{t0}`` (son horloge), le serveur répond
``clock.pong{t0, t1, t2}`` (t1 = réception, t2 = émission, horloge serveur),
le client note t3 à la réception. Pour chaque échange :

    rtt    = (t3 - t0) - (t2 - t1)
    offset = ((t1 - t0) + (t2 - t3)) / 2      # serveur - client

On garde la médiane des décalages des 4 échanges au plus court aller-retour
(sur 8 pings). La même logique existe côté web (``apps/web/src/lib/clock.ts``).
"""

from __future__ import annotations

import statistics
import time
from dataclasses import dataclass


def now_ms() -> int:
    return time.time_ns() // 1_000_000


def now_s() -> float:
    return time.time()


@dataclass(frozen=True)
class PingSample:
    t0: float
    t1: float
    t2: float
    t3: float

    @property
    def rtt(self) -> float:
        return (self.t3 - self.t0) - (self.t2 - self.t1)

    @property
    def offset(self) -> float:
        return ((self.t1 - self.t0) + (self.t2 - self.t3)) / 2.0


@dataclass(frozen=True)
class ClockEstimate:
    offset_ms: float
    rtt_ms: float
    samples: int


def estimate_offset(samples: list[PingSample], keep: int = 4) -> ClockEstimate:
    if not samples:
        raise ValueError("au moins un échantillon est nécessaire")
    best = sorted(samples, key=lambda s: s.rtt)[: max(1, keep)]
    return ClockEstimate(
        offset_ms=float(statistics.median(s.offset for s in best)),
        rtt_ms=float(statistics.median(s.rtt for s in best)),
        samples=len(samples),
    )
