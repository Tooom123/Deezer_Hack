"""Titres bannis des recommandations Deezer : jamais choisis par le DJ."""

from __future__ import annotations

from typing import Any

import pytest

from deezy_api.adapters.catalog_base import Track
from deezy_api.party import Party
from deezy_api.services import player as pl


class FakeAuth:
    def __init__(self, banned: set[str], artist_banned: set[str] | None = None) -> None:
        self.banned = banned
        self.artist_banned = artist_banned or set()
        self.calls = 0

    async def party_query(
        self, query: str, variables: dict[str, Any] | None = None
    ) -> dict[str, Any]:
        self.calls += 1
        tid = (variables or {})["trackId"]
        return {
            "track": {
                "isBannedFromRecommendation": tid in self.banned,
                "contributors": {
                    "edges": [{"node": {"isBannedFromRecommendation": tid in self.artist_banned}}]
                },
            }
        }


@pytest.fixture(autouse=True)
def _clear_cache() -> None:
    pl._ban_cache.clear()


@pytest.mark.asyncio
async def test_is_banned_track_and_artist(monkeypatch: pytest.MonkeyPatch) -> None:
    from deezy_api import deezer_auth as da

    fake = FakeAuth({"1"}, {"2"})
    monkeypatch.setattr(da, "deezer_auth", lambda: fake)
    assert await pl.is_banned(1) is True
    assert await pl.is_banned(2) is True  # artiste banni
    assert await pl.is_banned(3) is False
    await pl.is_banned(1)
    assert fake.calls == 3  # cache


@pytest.mark.asyncio
async def test_pick_skips_banned(monkeypatch: pytest.MonkeyPatch) -> None:
    from deezy_api import deezer_auth as da

    monkeypatch.setattr(da, "deezer_auth", lambda: FakeAuth({"10", "11"}))
    party = Party("4242")
    player: pl.Player = party.services["player"]
    queue = [10, 11, 12]

    async def picker() -> tuple[Track, str] | None:
        tid = next(t for t in queue if t not in player.timeline.excluded)
        return Track(id=tid, title=f"t{tid}", artist_id=1, artist_name="a"), "test"

    player.picker = picker
    got = await player.pick()
    assert got is not None and got[0].id == 12
    assert player.timeline.excluded == {10, 11}


@pytest.mark.asyncio
async def test_not_banned_without_deezer(monkeypatch: pytest.MonkeyPatch) -> None:
    from deezy_api import deezer_auth as da

    class Disconnected:
        async def party_query(self, *_: Any, **__: Any) -> None:
            return None

    monkeypatch.setattr(da, "deezer_auth", lambda: Disconnected())
    assert await pl.is_banned(99) is False
