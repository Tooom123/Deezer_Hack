"""Contexte de l'invité : intention d'arrivée (principe iso) et héritage vers son compte Deezer."""

from __future__ import annotations

import pytest

from deezy_api import protocol as P
from deezy_api.party import Party
from deezy_api.services import wiring
from deezy_api.services.catalog import catalog
from deezy_api.services.party_curve import intent_offset
from deezy_api.services.timeline import Playing


def test_intent_offset_starts_where_the_room_is_and_fades() -> None:
    assert intent_offset([], 0.0) == 0.0
    calm, hype = intent_offset(["decompress"] * 3, 0.0), intent_offset(["letgo"] * 3, 0.0)
    assert calm < 0 < hype
    assert intent_offset(["letgo"], 0.25) == pytest.approx(hype / 2)
    assert intent_offset(["letgo"], 0.6) == 0.0  # au pic, la salle a convergé


@pytest.mark.asyncio
async def test_curve_target_follows_arrival_intent() -> None:
    party = Party("CTX1")
    wiring.attach_all(party)
    curve = party.services["party_curve"]
    curve.compute(party.created_at)
    neutral = curve.target_energy
    g = await party.add_guest("Inès", kind="sim")
    g.public.intent = "decompress"
    curve.compute(party.created_at)
    assert curve.target_energy < neutral


@pytest.mark.asyncio
async def test_replay_hands_guest_context_to_deezer() -> None:
    party = Party("CTX2")
    wiring.attach_all(party)
    g = await party.add_guest("Inès", kind="sim")
    g.public.intent = "letgo"
    cat = catalog()
    tracks = list(cat.db.tracks.values())[:2]
    replay = party.services["replay"]
    for k, (t, e) in enumerate(((tracks[0], 0.3), (tracks[1], 0.9))):
        party.services["timeline"].current = Playing(track=cat.track_info(t), start_ts=1000)
        for i in range(3):
            replay.on_tick(
                P.StateTick(
                    ts=1000 + (k * 3 + i) * 250,
                    u=50.0,
                    ambiance="piste",
                    per_guest={g.id: P.GuestTick(energy=e, sync=0.5, dropped=False)},
                )
            )
    row = next(r for r in replay.summarize("ctx2")["guests"] if r["id"] == g.id)
    assert row["intent"] == "letgo"
    assert row["takeoff"]["trackId"] == tracks[1].id
    assert row["takeoff"]["energy"] == 90
    assert [t["trackId"] for t in row["topTracks"]] == [tracks[1].id, tracks[0].id]
