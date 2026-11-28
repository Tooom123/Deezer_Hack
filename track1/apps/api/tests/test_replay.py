"""Tests du jalon 9 : Replay « My Deezer Night » (collecte moments, playlist, récap DJ, persistance)."""

from __future__ import annotations

import pytest

from deezy_api import protocol as P
from deezy_api.party import Party
from deezy_api.services import wiring
from deezy_api.services.catalog import catalog
from deezy_api.services.replay import REPLAYS_DIR, ReplayService, load_replay


@pytest.mark.asyncio
async def test_replay_builds_summary_and_persists() -> None:
    party = Party("RPL9", host_name="Léa")
    wiring.attach_all(party)
    g1 = await party.add_guest("Inès", kind="sim")
    g2 = await party.add_guest("Lucas", kind="sim")

    from deezy_api.services.timeline import Playing

    cat = catalog()
    t = next(iter(cat.db.tracks.values()))
    party.services["timeline"].current = Playing(track=cat.track_info(t), start_ts=1000)

    replay: ReplayService = party.services["replay"]
    for i, (u, s1, s2) in enumerate(((42.0, 0.5, 0.4), (78.0, 0.9, 0.6), (86.0, 0.95, 0.7))):
        tick = P.StateTick(
            ts=1000 + i * 250,
            u=u,
            m=0.8,
            h=0.5,
            v=0.72,
            ambiance="piste",
            per_guest={
                g1.id: P.GuestTick(energy=0.8, sync=s1, dropped=False),
                g2.id: P.GuestTick(energy=0.6, sync=s2, dropped=False),
            },
        )
        replay.on_tick(tick)

    summary = replay.build_summary(replay_id="test-rpl9")
    assert summary["peakUnisson"] == 86
    assert summary["hostName"] == "Léa"
    assert summary["bestRhythm"]["name"] == "Inès"
    assert len(summary["playlist"]) == 1
    assert summary["playlist"][0]["deezerUrl"].startswith("https://www.deezer.com/track/")
    assert "Inès" in summary["djRecap"] or "86" in summary["djRecap"]

    loaded = load_replay("test-rpl9")
    assert loaded is not None
    assert loaded["id"] == "test-rpl9"
    (REPLAYS_DIR / "test-rpl9.json").unlink(missing_ok=True)
