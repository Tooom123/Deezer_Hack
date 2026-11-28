"""Le DJ dit les répliques demandées par les jeux (blind test, statues, veto, dédicace)."""

from __future__ import annotations

import asyncio
import json
from typing import Any

import pytest

from deezy_api.party import Party


async def _party_with_stage(code: str) -> tuple[Party, list[dict[str, Any]]]:
    party = Party(code)
    said: list[dict[str, Any]] = []

    async def capture(txt: str) -> None:
        msg = json.loads(txt)
        if msg["type"] == "dj.say":
            said.append(msg["data"])

    await party.connect("stage", capture, None)
    return party, said


async def test_blindtest_events_make_the_dj_speak() -> None:
    party, said = await _party_with_stage("DJR1")
    party.mode = "blindtest"

    await party.bus.publish("dj.request", {"event": "blindtest_start", "priority": 2})
    await party.bus.publish("dj.request", {"event": "blindtest_win", "name": "Inès", "priority": 2})
    await asyncio.sleep(0.05)

    assert [s["event"] for s in said] == ["blindtest_start", "blindtest_win"]
    assert "Inès" in said[1]["text"]


async def test_request_with_text_is_said_as_is_and_unknown_events_are_ignored() -> None:
    party, said = await _party_with_stage("DJR2")

    await party.bus.publish("dj.request", {"event": "custom"})
    await party.bus.publish("dj.request", {"event": "custom", "text": "Bienvenue à tous !"})
    await asyncio.sleep(0.05)

    assert [s["text"] for s in said] == ["Bienvenue à tous !"]


async def test_dj_request_never_blocks_the_game(monkeypatch: pytest.MonkeyPatch) -> None:
    party, said = await _party_with_stage("DJR3")
    party.mode = "blindtest"
    dj = party.services["dj_voice"]

    async def slow_synthesis(*_args: Any, **_kwargs: Any) -> None:
        await asyncio.sleep(0.4)

    monkeypatch.setattr(dj, "synthesize", slow_synthesis)
    loop = asyncio.get_running_loop()
    started = loop.time()
    await party.bus.publish("dj.request", {"event": "blindtest_win", "name": "Tom", "priority": 2})

    assert loop.time() - started < 0.2
    await asyncio.sleep(0.6)
    assert [s["event"] for s in said] == ["blindtest_win"]
