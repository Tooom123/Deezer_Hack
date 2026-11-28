"""Courbe de soirée : échauffement → montée → pic → redescente.

Fixe l'énergie cible selon le temps écoulé (``PARTY_CURVE_MINUTES``), corrigée en direct par
l'indice Unisson et plafonnée en mode apéro.
"""

from __future__ import annotations

from typing import TYPE_CHECKING

from .. import protocol as P
from .clock import now_ms

if TYPE_CHECKING:
    from ..party import Party

# Points clés (fraction de soirée, énergie de base, phase)
KEYFRAMES: list[tuple[float, float, P.CurvePhase]] = [
    (0.00, 0.35, "echauffement"),
    (0.20, 0.55, "echauffement"),
    (0.50, 0.80, "montee"),
    (0.70, 0.90, "pic"),
    (0.82, 0.82, "pic"),
    (1.00, 0.45, "redescente"),
]


# Énergie de départ associée à chaque intention d'arrivée (« tu viens pour… »)
INTENT_ENERGY: dict[str, float] = {"decompress": 0.25, "friends": 0.45, "meet": 0.5, "letgo": 0.75}
INTENT_WEIGHT = 0.5


def intent_offset(intents: list[str], frac: float) -> float:
    """Principe iso : on part de l'état d'arrivée de la salle, l'écart s'efface au pic.

    Moyenne des énergies d'intention comparée à l'échauffement prévu (0,45), pondérée par
    ``1 - frac / 0,5`` : plein effet à l'arrivée, nul à la moitié de la soirée.
    """
    known = [INTENT_ENERGY[i] for i in intents if i in INTENT_ENERGY]
    if not known:
        return 0.0
    fade = max(0.0, 1.0 - frac / 0.5)
    return INTENT_WEIGHT * (sum(known) / len(known) - 0.45) * fade


def planned_point(frac: float) -> tuple[float, P.CurvePhase]:
    """Énergie planifiée et phase à la fraction ``frac`` ∈ [0, 1] de la soirée."""
    f = max(0.0, min(1.0, frac))
    phase: P.CurvePhase = (
        "echauffement"
        if f < 0.20
        else ("montee" if f < 0.50 else ("pic" if f < 0.82 else "redescente"))
    )
    for i in range(len(KEYFRAMES) - 1):
        f0, e0, _ph0 = KEYFRAMES[i]
        f1, e1, _ph1 = KEYFRAMES[i + 1]
        if f <= f1:
            t = (f - f0) / max(1e-6, f1 - f0)
            return e0 + t * (e1 - e0), phase
    return KEYFRAMES[-1][1], "redescente"


class PartyCurve:
    def __init__(self, party: Party) -> None:
        self.party = party
        self.target_energy: float = 0.4
        self.phase: P.CurvePhase = "echauffement"
        self.manual_offset: float = 0.0

    def duration_ms(self) -> float:
        mins = max(1.0, float(self.party.settings.party_curve_minutes))
        return mins * 60_000.0

    def nudge(self, delta: float) -> None:
        self.manual_offset = max(-0.35, min(0.35, self.manual_offset + delta))

    def compute(self, ts: int) -> None:
        elapsed = max(0.0, float(ts - self.party.created_at))
        frac = min(1.0, elapsed / self.duration_ms())
        base, phase = planned_point(frac)
        self.phase = phase
        unisson = self.party.services.get("unisson")
        u = float(unisson.u) if unisson is not None else 0.5
        # Correction en direct par l'indice : si la salle accroche, on pousse légèrement.
        correction = 0.12 * (u - 0.5)
        intents = [g.public.intent for g in self.party.guests.values() if g.public.intent]
        target = base + correction + intent_offset(intents, frac) + self.manual_offset
        if self.party.ambiance == "apero":
            target = min(target, 0.48)
        self.target_energy = round(max(0.2, min(0.95, target)), 3)

    def points(self, n: int = 20) -> list[P.CurvePoint]:
        dur = self.duration_ms()
        unisson = self.party.services.get("unisson")
        hist = list(unisson.history) if unisson is not None else []
        out: list[P.CurvePoint] = []
        now = now_ms()
        for i in range(n):
            frac = i / max(1, n - 1)
            t_ms = int(self.party.created_at + frac * dur)
            target, phase = planned_point(frac)
            u_val: float | None = None
            if hist and t_ms <= now:
                # moyenne des points d'historique proches de ce créneau
                slot = dur / max(1, n - 1)
                near = [p.u for p in hist if abs(p.ts - t_ms) <= slot * 0.6]
                if near:
                    u_val = round(sum(near) / len(near), 1)
            out.append(P.CurvePoint(t=t_ms, target=round(target, 3), u=u_val, phase=phase))
        return out


def attach(party: Party) -> None:
    curve = PartyCurve(party)
    party.services["party_curve"] = curve

    async def on_tick(ts: int) -> None:
        curve.compute(ts)

    def decorate_tick(tick: P.StateTick) -> None:
        tick.target_energy = curve.target_energy
        tick.curve_phase = curve.phase

    def on_snapshot(snap: P.StateSnapshot) -> None:
        snap.curve = curve.points()

    party.on_tick(on_tick)
    party.decorate_tick(decorate_tick)
    party.on_snapshot(on_snapshot)
