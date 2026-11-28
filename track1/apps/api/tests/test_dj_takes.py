"""Meilleure prise sur N et cache des répliques du DJ."""

from __future__ import annotations

import io
import wave
from pathlib import Path

import numpy as np
import pytest

from deezy_api.adapters.gradium import energy_level, prosody_for
from deezy_api.services import dj_takes as dt


def _wav(f0_fn, seconds: float = 1.5, sr: int = 48000) -> bytes:  # type: ignore[no-untyped-def]
    t = np.arange(int(seconds * sr)) / sr
    phase = 2 * np.pi * np.cumsum(f0_fn(t)) / sr
    env = 0.25 + 0.7 * (np.sin(2 * np.pi * 2 * t) > 0)  # syllabes fortes / faibles
    x = 0.5 * env * np.sin(phase)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes((x * 32767).astype(np.int16).tobytes())
    return buf.getvalue()


FLAT = _wav(lambda t: np.full_like(t, 160.0))
LIVELY = _wav(lambda t: 160.0 * 2 ** (6 * np.sin(2 * np.pi * 1.5 * t) / 12))  # ±6 demi-tons


def test_intensity_prefers_lively_take() -> None:
    assert dt.intensity(LIVELY) > dt.intensity(FLAT) + 1.0


@pytest.mark.asyncio
async def test_best_of_keeps_most_intense() -> None:
    queue = [FLAT, LIVELY, FLAT]

    async def make() -> bytes:
        return queue.pop(0)

    wav, score = await dt.best_of(make, takes=3)
    assert wav == LIVELY and score > 0


@pytest.mark.asyncio
async def test_best_of_survives_failed_takes() -> None:
    calls = 0

    async def make() -> bytes:
        nonlocal calls
        calls += 1
        if calls < 3:
            raise OSError("réseau")
        return FLAT

    wav, _ = await dt.best_of(make, takes=3)
    assert wav == FLAT


def test_cache_roundtrip_and_key(tmp_path: Path) -> None:
    k1 = dt.take_key("v", "default", "Allez !", {"temp": 1.25, "padding_bonus": -1.5})
    k2 = dt.take_key("v", "default", "Allez !", {"padding_bonus": -1.5, "temp": 1.25})
    assert k1 == k2  # ordre des réglages sans effet
    assert k1 != dt.take_key("v2", "default", "Allez !", {"temp": 1.25, "padding_bonus": -1.5})
    assert dt.cached_take(k1, tmp_path) is None
    dt.store_take(k1, FLAT, tmp_path)
    assert dt.cached_take(k1, tmp_path) == FLAT


def test_energy_levels_and_prosody() -> None:
    assert energy_level(0.7) == energy_level(0.85) == 0.8
    assert energy_level(0.95) == energy_level(1.0) == 1.0
    assert prosody_for(1.0) == {"temp": 1.25, "padding_bonus": -1.5}  # meilleur réglage mesuré
    assert prosody_for(0.7) == {"temp": 1.15, "padding_bonus": -1.26}
