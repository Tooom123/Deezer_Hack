"""Branche tous les services sur une soirée.

Chaque service expose ``attach(party)`` : il enregistre ses handlers de messages,
ses hooks de tick et de snapshot, et s'abonne au bus. L'ordre compte : le tick
exécute les hooks dans l'ordre d'attache (signal → indice → décrochage → …).
"""

from __future__ import annotations

from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from ..party import Party


def attach_all(party: Party) -> None:
    from . import (
        ambiance,
        blindtest,
        bonus,
        deezy,
        dj_voice,
        dropout,
        intents,
        memories,
        party_curve,
        player,
        recommender,
        recorder,
        replay,
        sensors,
        simulator,
        taste,
        timeline,
        unisson_index,
        voice_input,
    )

    for module in (
        sensors,
        taste,
        deezy,
        timeline,
        unisson_index,
        dropout,
        ambiance,
        party_curve,
        player,
        recommender,
        dj_voice,
        blindtest,
        bonus,
        replay,
        memories,
        intents,
        voice_input,
        simulator,
        recorder,
    ):
        module.attach(party)
