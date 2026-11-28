from __future__ import annotations

import pytest

from deezy_api import protocol as P
from deezy_api.adapters.catalog_base import Track
from deezy_api.party import Party
from deezy_api.services.clock import now_ms
from deezy_api.services.player import FADE_BEATS, match_rate, transition_time
from deezy_api.services.timeline import Playing


def _info(tid: int, bpm: float, first_beat: float = 0.2) -> P.TrackInfo:
    return P.TrackInfo(
        id=tid, title=f"t{tid}", artist="a", artist_id=1, audio_url="/x", bpm=bpm,
        first_beat=first_beat, beat_period=60.0 / bpm, duration_ms=30000,
    )  # fmt: skip


def test_match_rate_bounded_to_4_percent() -> None:
    assert match_rate(124, 120) == pytest.approx(124 / 120)
    assert match_rate(120, 124) == pytest.approx(120 / 124)
    assert match_rate(128, 100) == 1.0  # trop loin : on ne touche à rien
    assert match_rate(122, 60.5) == pytest.approx(122 / 121)  # demi-tempo ramené
    assert match_rate(0, 120) == 1.0


def test_transition_lands_on_bar_boundary() -> None:
    p = Playing(track=_info(1, 120, first_beat=0.3), start_ts=10_000)
    tr = transition_time(p, 10_000 + 9_100)
    bar_ms = 4 * 500
    first = 10_000 + 300
    assert (tr - first) % bar_ms == pytest.approx(0)
    assert tr >= 10_000 + 9_100
    assert tr - (10_000 + 9_100) < bar_ms


@pytest.mark.asyncio
async def test_player_aligns_next_first_beat_on_transition(monkeypatch: pytest.MonkeyPatch) -> None:
    party = Party("PLAY")
    player = party.services["player"]
    tl = party.services["timeline"]
    tl.current = Playing(track=_info(1, 120, first_beat=0.25), start_ts=now_ms() - 20_000)

    nxt = Track(id=2, title="Suivant", artist_id=9, artist_name="B", bpm=123)

    async def pick() -> tuple[Track, str]:
        return nxt, "pour le test"

    from deezy_api.services import catalog as cat_mod

    cat = cat_mod.catalog()
    cat.db.tracks[2] = nxt
    monkeypatch.setattr(cat, "track", lambda tid, fresh=False: _async(nxt))
    player.picker = pick
    await player._prepare(float(now_ms() + 3000))
    assert tl.next is not None
    info = tl.next.track
    # le premier temps du titre entrant tombe exactement sur la transition (frontière de mesure)
    assert player.transition_ts == pytest.approx(
        tl.next.start_ts + info.first_beat * 1000 / tl.next.rate, abs=1.0
    )
    first_cur = tl.current.start_ts + 250
    assert (player.transition_ts - first_cur) % 2000 == pytest.approx(0, abs=1.0)
    assert 0.96 <= tl.next.rate <= 1.04
    assert FADE_BEATS == 8


async def _async(x: object) -> object:
    return x
