"""Playlist « Notre soirée » sur Deezer (GraphQL simulé)."""

from __future__ import annotations

from typing import Any

import pytest

from deezy_api.services import deezer_playlist as dp


class FakeAuth:
    def __init__(self, add_result: dict[str, Any] | None = None, connected: bool = True) -> None:
        self.calls: list[tuple[str, dict[str, Any] | None]] = []
        self.add_result = add_result or {
            "__typename": "PlaylistAddTracksOutput",
            "addedTrackIds": ["1", "2"],
        }
        self.connected = connected

    def party_session(self) -> object | None:
        return object() if self.connected else None

    async def party_query(
        self, query: str, variables: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        self.calls.append((query, variables))
        if "createPlaylist" in query:
            return {"createPlaylist": {"playlist": {"id": "987"}}}
        if "addTracksToPlaylist" in query:
            return {"addTracksToPlaylist": self.add_result}
        raise AssertionError(query)


@pytest.mark.asyncio
async def test_save_party_playlist(monkeypatch: pytest.MonkeyPatch) -> None:
    fake = FakeAuth()
    monkeypatch.setattr(dp, "deezer_auth", lambda: fake)
    res = await dp.save_party_playlist("Notre soirée", "desc", [1, 2, 2, 0])
    assert res == {"id": "987", "url": "https://www.deezer.com/playlist/987", "added": 2}
    create_vars = fake.calls[0][1]
    assert create_vars == {
        "input": {
            "title": "Notre soirée",
            "description": "desc",
            "isPrivate": False,
            "isCollaborative": False,
        }
    }
    assert fake.calls[1][1] == {"input": {"playlistId": "987", "trackIds": ["1", "2"]}}


@pytest.mark.asyncio
async def test_save_party_playlist_errors(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(dp, "deezer_auth", lambda: FakeAuth(connected=False))
    with pytest.raises(dp.PlaylistError, match="Connectez Deezer"):
        await dp.save_party_playlist("t", "d", [1])
    monkeypatch.setattr(dp, "deezer_auth", lambda: FakeAuth())
    with pytest.raises(dp.PlaylistError, match="Aucun titre"):
        await dp.save_party_playlist("t", "d", [])
    refused = FakeAuth({"__typename": "PlaylistAddTracksError", "isNotAllowed": True})
    monkeypatch.setattr(dp, "deezer_auth", lambda: refused)
    with pytest.raises(dp.PlaylistError, match="refuse"):
        await dp.save_party_playlist("t", "d", [1])


def test_replay_route_saves_once(monkeypatch: pytest.MonkeyPatch, tmp_path: Any) -> None:
    from fastapi.testclient import TestClient

    from deezy_api import routes
    from deezy_api.main import app
    from deezy_api.services import replay as rp

    monkeypatch.setattr(rp, "REPLAYS_DIR", tmp_path)
    rp.save_replay(
        "1234-abc", {"id": "1234-abc", "code": "1234", "playlist": [{"id": 11}, {"id": 12}]}
    )
    monkeypatch.setattr(routes, "load_replay", rp.load_replay)
    calls: list[list[int]] = []

    async def fake_save(title: str, desc: str, ids: list[int], **_: Any) -> dict[str, Any]:
        calls.append(ids)
        return {"id": "5", "url": "https://www.deezer.com/playlist/5", "added": len(ids)}

    monkeypatch.setattr(dp, "save_party_playlist", fake_save)
    client = TestClient(app)
    first = client.post("/api/replays/1234-abc/deezer-playlist").json()
    second = client.post("/api/replays/1234-abc/deezer-playlist").json()
    assert first == second == {"id": "5", "url": "https://www.deezer.com/playlist/5", "added": 2}
    assert calls == [[11, 12]]  # créée une seule fois
