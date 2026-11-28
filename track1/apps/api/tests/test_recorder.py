"""Enregistrement de session : les départs d'invités sont rejoués."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from deezy_api.party import Party
from deezy_api.services import recorder as R


async def test_recorder_logs_guest_departures(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(R, "SESSIONS_DIR", tmp_path)
    party = Party("RECT")
    rec = party.services["recorder"]
    rec.start()
    guest = await party.add_guest("Inès", kind="sim")
    await party.remove_guest(guest.id)
    name = rec.stop()
    assert name is not None
    entries = [json.loads(line) for line in (tmp_path / name).read_text("utf-8").splitlines()]
    kinds = [e.get("kind") for e in entries]
    assert kinds == ["header", "guest", "left"]
    assert entries[2]["g"] == guest.id
