"""Reconnexion d'un téléphone : l'invité reprend sa place au lieu d'être dupliqué."""

from __future__ import annotations

from deezy_api import protocol as P
from deezy_api.party import Party


async def _noop(_txt: str) -> None:
    return None


async def _join(party: Party, name: str) -> str:
    client = await party.connect("guest", _noop, None)
    await party.dispatch(client, "hello", P.Hello(role="guest", name=name))
    assert client.guest_id is not None
    await party.disconnect(client)
    assert party.guests[client.guest_id].public.connected is False
    return client.guest_id


async def test_guest_resumes_with_id_from_websocket_url() -> None:
    party = Party("RCN1")
    gid = await _join(party, "Inès")

    again = await party.connect("guest", _noop, gid)
    await party.dispatch(again, "hello", P.Hello(role="guest"))

    assert again.guest_id == gid
    assert list(party.guests) == [gid]
    assert party.guests[gid].public.connected is True
    assert party.guests[gid].name == "Inès"


async def test_guest_resumes_with_id_from_hello_message() -> None:
    party = Party("RCN2")
    gid = await _join(party, "Malik")

    again = await party.connect("guest", _noop, None)
    await party.dispatch(again, "hello", P.Hello(role="guest", guest_id=gid))

    assert again.guest_id == gid
    assert list(party.guests) == [gid]
    assert party.guests[gid].public.connected is True
