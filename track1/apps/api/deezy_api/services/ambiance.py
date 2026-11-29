"""Mode ambiance : passage automatique apéro ↔ piste avec hystérésis.

Observe la part de parole (``speech_ratio``), l'énergie moyenne de mouvement et l'indice Unisson.
Ajuste le volume (``tick.volume``) et annonce tout changement via ``mode.change`` et le bus.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from .. import protocol as P
from .clock import now_ms

if TYPE_CHECKING:
    from ..party import Party

VOLUME_APERO = 0.62
VOLUME_PISTE = 1.0
# le volume monte aussi avec l'ambiance (indice 0..100), en même temps que le décor de la Scène
VOLUME_RANGE: dict[str, tuple[float, float]] = {"apero": (0.6, 0.78), "piste": (0.8, 1.0)}


class AmbianceEngine:
    def __init__(self, party: Party) -> None:
        self.party = party
        self.volume: float = VOLUME_APERO if party.ambiance == "apero" else VOLUME_PISTE
        self._piste_since: int | None = None
        self._apero_since: int | None = None
        self._manual_until: int = 0

    def _hold_ms(self, to_piste: bool) -> int:
        if self.party.settings.demo_mode:
            return 4_000 if to_piste else 5_000
        return 30_000

    async def set_ambiance(self, target: P.Ambiance, reason: str, manual: bool = False) -> None:
        if manual:
            self._manual_until = now_ms() + 30_000
        if self.party.ambiance == target:
            return
        self.party.ambiance = target
        self._piste_since = None
        self._apero_since = None
        await self.party.broadcast(
            "mode.change",
            P.ModeChange(mode=self.party.mode, ambiance=target, reason=reason),
        )
        label = "piste de danse" if target == "piste" else "apéro"
        self.party.log("ambiance", f"Passage en mode {label} ({reason})")
        await self.party.bus.publish(
            "ambiance.changed", {"ambiance": target, "reason": reason, "manual": manual}
        )

    async def on_tick(self, ts: int) -> None:
        lo, hi = VOLUME_RANGE["piste" if self.party.ambiance == "piste" else "apero"]
        unisson_now = self.party.services.get("unisson")
        u = unisson_now.u100() / 100.0 if unisson_now is not None else 0.0
        target_vol = lo + (hi - lo) * max(0.0, min(1.0, u))
        self.volume += (target_vol - self.volume) * 0.15

        if not self.party.flags.get("ambiance_auto", True):
            return
        if ts < self._manual_until:
            return
        unisson = self.party.services.get("unisson")
        if unisson is None or not unisson.per_guest:
            return

        energies = [g.energy for g in unisson.per_guest.values()]
        mean_energy = sum(energies) / len(energies)
        u100 = unisson.u100()
        speech = unisson.speech_ratio

        if self.party.ambiance == "apero":
            wants_piste = (mean_energy >= 0.45 or u100 >= 45.0) and (
                speech is None or speech < 0.48
            )
            if wants_piste:
                if self._piste_since is None:
                    self._piste_since = ts
                elif ts - self._piste_since >= self._hold_ms(to_piste=True):
                    await self.set_ambiance("piste", "la salle bouge et entre sur la piste")
            else:
                self._piste_since = None
        else:
            wants_apero = (speech is not None and speech >= 0.55) and mean_energy < 0.34
            if wants_apero:
                if self._apero_since is None:
                    self._apero_since = ts
                elif ts - self._apero_since >= self._hold_ms(to_piste=False):
                    await self.set_ambiance("apero", "la salle discute, on calme le jeu")
            else:
                self._apero_since = None


def attach(party: Party) -> None:
    eng = AmbianceEngine(party)
    party.services["ambiance"] = eng
    party.on_tick(eng.on_tick)

    def decorate_tick(tick: P.StateTick) -> None:
        tick.volume = round(eng.volume, 3)

    party.decorate_tick(decorate_tick)

    async def on_console(evt: dict[str, Any]) -> None:
        if evt.get("cmd") == "ambiance.force":
            amb = (evt.get("args") or {}).get("ambiance")
            if amb in ("apero", "piste"):
                await eng.set_ambiance(amb, "forcé à la régie", manual=True)

    party.bus.subscribe("console.command", on_console)
