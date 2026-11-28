"""Jamais de musique coupée par un invité ; point de départ des manches de blind test."""

from __future__ import annotations

import json
from typing import Any

import pytest

from deezy_api import protocol as P
from deezy_api.adapters.catalog_base import Track
from deezy_api.party import Party
from deezy_api.services import blindtest as bt
from deezy_api.services.timeline import Playing


def _info(tid: int, ms: int = 200_000) -> P.TrackInfo:
    return P.TrackInfo(
        id=tid, title=f"t{tid}", artist="a", artist_id=1, audio_url="/a", duration_ms=ms
    )


def _playing(party: Party) -> Any:
    player = party.services["player"]
    player.timeline.current = Playing(track=_info(1), start_ts=0, rate=1.0, reason="test")
    return player


@pytest.mark.asyncio
async def test_voice_skip_waits_for_end_of_track() -> None:
    party = Party("6001")
    player = _playing(party)
    skips: list[int] = []

    async def no_skip(*_: Any, **__: Any) -> None:
        skips.append(1)

    player.skip = no_skip  # type: ignore[method-assign]
    await party.dispatch(None, "intent.text", P.IntentText(text="passe au titre suivant"))
    await party.dispatch(None, "intent.text", P.IntentText(text="suivant !"))  # spam
    assert skips == []  # rien n'est coupé
    assert player.skip_requested is True
    assert player.timeline.current.track.id == 1
    assert player.request_next() is False  # une seule demande retenue


@pytest.mark.asyncio
async def test_request_resets_after_switch() -> None:
    party = Party("6002")
    player = _playing(party)
    assert player.request_next("g1") is True
    player.timeline.next = Playing(track=_info(2), start_ts=0, rate=1.0, reason="test")
    await player._switch(0)
    assert player.skip_requested is False


@pytest.mark.asyncio
async def test_veto_majority_does_not_cut() -> None:
    party = Party("6003")
    player = _playing(party)
    skips: list[int] = []

    async def no_skip(*_: Any, **__: Any) -> None:
        skips.append(1)

    player.skip = no_skip  # type: ignore[method-assign]
    bonus = party.services["bonus"]
    bonus.veto.needed = 1
    from deezy_api.party import Guest

    party.guests["g1"] = Guest(public=P.GuestPublic(id="g1", name="Inès"))
    await bonus.cast_veto("g1")
    assert skips == [] and player.skip_requested is True


@pytest.mark.asyncio
async def test_track_force_with_offset(monkeypatch: pytest.MonkeyPatch) -> None:
    party = Party("6004")
    sent: list[dict[str, Any]] = []

    async def capture(txt: str) -> None:
        sent.append(json.loads(txt))

    await party.connect("stage", capture, None)
    player = party.services["player"]
    t = Track(id=77, title="t77", artist_id=1, artist_name="a", duration=200)

    async def fake_track(_tid: int, **_: Any) -> Track:
        return t

    from deezy_api.services import player as pl

    monkeypatch.setattr(pl.catalog(), "track", fake_track)
    monkeypatch.setattr(pl.catalog(), "track_info", lambda tr: _info(tr.id, 200_000))
    await party.bus.publish(
        "console.command", {"cmd": "track.force", "args": {"trackId": 77, "offsetMs": 70_000}}
    )
    import asyncio

    await asyncio.sleep(0.05)
    load = next(m["data"] for m in sent if m["type"] == "player.load")
    assert load["offsetMs"] == 70_000
    assert load["track"]["durationMs"] == 130_000  # durée restante
    assert player.timeline.next.track.duration_ms == 130_000


def test_round_offset(monkeypatch: pytest.MonkeyPatch) -> None:
    track = Track(id=1, title="t", artist_id=1, artist_name="a", duration=200)
    s = bt.get_settings()
    monkeypatch.setattr(bt, "get_settings", lambda: s.model_copy(update={"player": "sdk"}))
    assert bt.round_offset_ms("classique", track) == 70_000  # 35 % du titre
    assert bt.round_offset_ms("intro_eclair", track) == 0  # l'intro, justement
    monkeypatch.setattr(bt, "get_settings", lambda: s.model_copy(update={"player": "preview"}))
    assert bt.round_offset_ms("classique", track) == 0  # extraits 30 s : déjà au milieu
