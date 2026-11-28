"""Personnage GLB choisi par l'invité : attribué par défaut, modifiable, persistant."""

from deezy_api import protocol as P
from deezy_api.services.deezy import compute_dna


def test_personnage_par_defaut_tire_de_la_graine() -> None:
    dna = compute_dna("invite-1", [], ["pop"])
    assert dna.character in P.CHARACTERS


def test_personnage_choisi_conserve() -> None:
    assert compute_dna("invite-1", [], [], character="rouge").character == "rouge"
    assert compute_dna("invite-1", [], [], character="brume").character == "brume"


def test_message_deezy_update_accepte_le_personnage() -> None:
    msg = P.DeezyUpdate.model_validate({"character": "rouge"})
    assert msg.character == "rouge"
