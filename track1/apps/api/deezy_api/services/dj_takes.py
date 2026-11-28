"""Meilleure prise sur N : le DJ ne sonne jamais mou.

Gradium échantillonne : à réglage égal, une prise est vivante, la suivante plate (mesuré le
28/11 : variation de hauteur de 2,8 à 7,4 demi-tons selon les prises). On génère donc N prises
en parallèle et on garde la plus intense (variation de hauteur + dynamique). Les répliques sans
variable sont pré-générées (``scripts/pregen_dj.py``) : servies instantanément, sans latence.
"""

from __future__ import annotations

import asyncio
import hashlib
import io
import wave
from collections.abc import Awaitable, Callable
from pathlib import Path

import numpy as np

from ..settings import CACHE_DIR

TAKES_DIR = CACHE_DIR / "dj_takes"


def take_key(voice_id: str, model: str, text: str, prosody: dict[str, float]) -> str:
    raw = f"{voice_id}|{model}|{text}|{sorted(prosody.items())}"
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()[:20]


def cached_take(key: str, directory: Path = TAKES_DIR) -> bytes | None:
    path = directory / f"{key}.wav"
    try:
        return path.read_bytes()
    except OSError:
        return None


def store_take(key: str, wav: bytes, directory: Path = TAKES_DIR) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    tmp = directory / f"{key}.tmp"
    tmp.write_bytes(wav)
    tmp.replace(directory / f"{key}.wav")


def intensity(wav: bytes) -> float:
    """Score d'intensité d'une prise : variation de hauteur (demi-tons) + 0,25 × dynamique (dB).

    Mesure rapide (YIN sur 16 kHz, quelques dizaines de ms) pour choisir en direct.
    """
    import librosa

    with wave.open(io.BytesIO(wav)) as w:
        sr = w.getframerate()
        x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
    if len(x) < sr // 4:
        return 0.0
    y = librosa.resample(x, orig_sr=sr, target_sr=16000)
    frame = 512
    rms = librosa.feature.rms(y=y, frame_length=frame, hop_length=frame // 2)[0]
    f0 = librosa.yin(y, fmin=70, fmax=500, sr=16000, frame_length=frame * 2, hop_length=frame // 2)
    n = min(len(f0), len(rms))
    voiced = f0[:n][rms[:n] > max(0.02, float(np.percentile(rms, 40)))]
    if len(voiced) < 5:
        return 0.0
    semis = 12 * np.log2(voiced / np.median(voiced))
    loud = rms[rms > 0.01]
    dyn = 20 * np.log10(np.percentile(loud, 95) / np.percentile(loud, 20)) if len(loud) > 5 else 0.0
    return float(np.std(semis) + 0.25 * dyn)


async def best_of(make: Callable[[], Awaitable[bytes]], takes: int = 3) -> tuple[bytes, float]:
    """Génère ``takes`` prises en parallèle et renvoie la plus intense (et son score)."""
    results = await asyncio.gather(*(make() for _ in range(max(1, takes))), return_exceptions=True)
    wavs = [r for r in results if isinstance(r, bytes) and r]
    if not wavs:
        err = next((r for r in results if isinstance(r, BaseException)), None)
        raise err if err else RuntimeError("aucune prise")
    if len(wavs) == 1:
        return wavs[0], 0.0
    scores = await asyncio.to_thread(lambda: [intensity(w) for w in wavs])
    i = int(np.argmax(scores))
    return wavs[i], float(scores[i])
