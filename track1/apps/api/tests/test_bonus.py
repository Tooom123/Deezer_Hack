"""Tests du jalon 10 : bonus (Statues musicales, Dédicaces, Veto) et rapport artiste."""

from __future__ import annotations

import pytest

from deezy_api import protocol as P
from deezy_api.party import Party
from deezy_api.services import wiring
from deezy_api.services.bonus import BonusService


@pytest.mark.asyncio
async def test_veto_and_statues_respect_flags() -> None:
    party = Party("BON1")
    wiring.attach_all(party)
    g1 = await party.add_guest("Inès", kind="sim")
    g2 = await party.add_guest("Lucas", kind="sim")

    bonus: BonusService = party.services["bonus"]

    # Veto : 1er vote -> 1/2
    await bonus.cast_veto(g1.id)
    assert len(bonus.veto.votes) == 1
    assert g1.jokers == 1

    # 2e vote -> seuil atteint, reset veto
    await bonus.cast_veto(g2.id)
    assert len(bonus.veto.votes) == 0
    assert g2.jokers == 1

    # Statues : phase frozen élimine un invité qui bouge
    bonus.statues = P.StatuesState(phase="frozen", round=1, alive=[g1.id, g2.id], out=[], caught=[])
    tick = P.StateTick(
        ts=1000,
        u=50.0,
        ambiance="piste",
        per_guest={
            g1.id: P.GuestTick(energy=0.7, sync=0.5, dropped=False),
            g2.id: P.GuestTick(energy=0.05, sync=0.5, dropped=False),
        },
    )
    bonus.on_tick(tick)
    assert g1.id in bonus.statues.out
    assert g2.id in bonus.statues.alive
