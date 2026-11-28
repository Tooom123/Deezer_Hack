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


async def test_chaque_telephone_qui_scanne_a_un_perso_varie() -> None:
    from deezy_api.party import Client, Party

    party = Party("1234")
    persos = []
    for i in range(5):

        async def send(_text: str) -> None:
            return None

        client = Client(id=f"c{i}", role="guest", send_text=send)
        await party.dispatch(client, "hello", P.Hello(role="guest", client_version="1"))
        g = party.guests[client.guest_id or ""]
        assert g.public.deezy is not None and g.public.deezy.character in P.CHARACTERS
        persos.append(g.public.deezy.character)
    # cinq invités, cinq persos différents (le moins porté d'abord)
    assert sorted(persos) == sorted(P.CHARACTERS)


def test_reponse_du_micro_de_la_scene_attribuee_par_le_prenom() -> None:
    from deezy_api.party import Guest, Party

    party = Party("4321")
    bt = party.services["blindtest"]
    for gid, name in [("g1", "Tom"), ("g2", "Inès")]:
        party.guests[gid] = Guest(public=P.GuestPublic(id=gid, name=name))
    assert bt.attribute_room_answer("Tom : c'est Stromae") == ("g1", "Stromae")
    assert bt.attribute_room_answer("ines dit Angèle")[0] == "g2"
    assert bt.attribute_room_answer("Stromae") == (None, "Stromae")
    bt.state.speaking = ["g2"]
    assert bt.attribute_room_answer("Stromae") == ("g2", "Stromae")
