"""Détection de décrochage (« qui décroche »).

Un invité est considéré en décrochage quand son engagement (mouvement + contribution à l'indice)
reste plus d'un écart type sous la moyenne du groupe pendant 20 s en mode démo (60 s sinon).
Le DJ choisit alors le titre suivant dans ses goûts et son Deezy pâlit puis s'assoit.
"""

from __future__ import annotations

import math
from typing import TYPE_CHECKING

from .. import protocol as P

if TYPE_CHECKING:
    from ..party import Party

DEMO_HOLD_MS = 20_000
NORMAL_HOLD_MS = 60_000
RECOVER_HOLD_MS = 3_000
RESCUE_COOLDOWN_MS = 90_000


class DropoutDetector:
    def __init__(self, party: Party) -> None:
        self.party = party
        self._low_since: dict[str, int] = {}
        self._recover_since: dict[str, int] = {}
        self._dropped: set[str] = set()
        self._rescued_at: dict[str, int] = {}

    def is_dropped(self, guest_id: str) -> bool:
        return guest_id in self._dropped

    def dropped_ids(self) -> list[str]:
        return [gid for gid in self._dropped if gid in self.party.guests]

    def next_rescue_guest(self, now: int) -> str | None:
        """Retourne un invité décroché qui n'a pas encore eu son titre de rattrapage."""
        for gid in self.dropped_ids():
            last = self._rescued_at.get(gid, 0)
            if now - last >= RESCUE_COOLDOWN_MS:
                return gid
        return None

    def mark_rescued(self, guest_id: str, now: int, track_title: str) -> None:
        self._rescued_at[guest_id] = now
        g = self.party.guests.get(guest_id)
        if g is not None:
            self.party.log("dropout", f"Rattrapage pour {g.name} : {track_title}")

    async def on_tick(self, ts: int) -> None:
        if not self.party.flags.get("dropout", True):
            self._dropped.clear()
            self._low_since.clear()
            return

        unisson = self.party.services.get("unisson")
        if unisson is None or len(unisson.per_guest) < 2:
            return

        # Engagement par invité : énergie + contribution à l'unisson
        scores: dict[str, float] = {}
        for gid, gt in unisson.per_guest.items():
            scores[gid] = 0.65 * float(gt.energy) + 0.35 * (float(gt.u) / 100.0)

        vals = list(scores.values())
        mean = sum(vals) / len(vals)
        var = sum((v - mean) ** 2 for v in vals) / len(vals)
        std = math.sqrt(var)
        hold_ms = DEMO_HOLD_MS if self.party.settings.demo_mode else NORMAL_HOLD_MS

        # Nettoie les invités partis
        for gid in list(self._dropped):
            if gid not in scores:
                self._dropped.discard(gid)
                self._low_since.pop(gid, None)
                self._recover_since.pop(gid, None)

        for gid, sc in scores.items():
            below = (std >= 0.05 and sc < mean - std) or (mean >= 0.42 and sc < 0.16)
            if gid not in self._dropped:
                if below:
                    since = self._low_since.setdefault(gid, ts)
                    if ts - since >= hold_ms:
                        self._dropped.add(gid)
                        self._recover_since.pop(gid, None)
                        g = self.party.guests.get(gid)
                        name = g.name if g else gid
                        await self.party.broadcast(
                            "dropout.alert",
                            P.DropoutAlert(guest_id=gid, name=name, active=True),
                        )
                        self.party.log("dropout", f"{name} décroche — rattrapage au prochain titre")
                        await self.party.bus.publish(
                            "dropout.detected", {"guest_id": gid, "name": name}
                        )
                else:
                    self._low_since.pop(gid, None)
            else:
                # Déjà décroché : vérifie s'il revient dans le groupe
                recovered = not below and (sc >= mean - 0.5 * std or sc >= 0.35)
                if recovered:
                    since = self._recover_since.setdefault(gid, ts)
                    if ts - since >= RECOVER_HOLD_MS:
                        self._dropped.discard(gid)
                        self._low_since.pop(gid, None)
                        self._recover_since.pop(gid, None)
                        g = self.party.guests.get(gid)
                        name = g.name if g else gid
                        await self.party.broadcast(
                            "dropout.alert",
                            P.DropoutAlert(guest_id=gid, name=name, active=False),
                        )
                        self.party.log("dropout", f"{name} est de retour dans le rythme")
                        await self.party.bus.publish(
                            "dropout.recovered", {"guest_id": gid, "name": name}
                        )
                else:
                    self._recover_since.pop(gid, None)


def attach(party: Party) -> None:
    det = DropoutDetector(party)
    party.services["dropout"] = det
    party.on_tick(det.on_tick)
