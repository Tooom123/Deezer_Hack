"""Test de charge Gradium réel : N transcriptions en parallèle + la voix du DJ.

Simule plusieurs invités qui appuient sur « parler au DJ » en même temps (blind test).
Usage (depuis apps/api) : uv run python scripts/gradium_load.py 3 6
Utilise la clé de track1/.env ; consomme un peu de crédit Gradium.
"""

from __future__ import annotations

import asyncio
import io
import statistics
import sys
import time
import wave

import numpy as np

from deezy_api.adapters.gradium import GradiumASR, GradiumTTS
from deezy_api.settings import get_settings

PHRASE = "Deezy, lance un blind test avec les titres de la soirée"


def to_pcm24k(wav: bytes) -> bytes:
    with wave.open(io.BytesIO(wav)) as w:
        sr = w.getframerate()
        x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32)
    n = int(len(x) * 24000 / sr)
    return np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x).astype(np.int16).tobytes()


async def one_asr(asr: GradiumASR, pcm: bytes) -> tuple[float, str | None, str]:
    async def chunks():  # type: ignore[no-untyped-def]
        yield pcm

    t0 = time.perf_counter()
    try:
        text = await asr.transcribe(chunks(), lang="fr", keyword_boost=["Deezy", "blind", "test"])
        return time.perf_counter() - t0, None, text
    except Exception as exc:
        return time.perf_counter() - t0, type(exc).__name__ + ": " + str(exc)[:80], ""


async def main(levels: list[int]) -> int:
    s = get_settings()
    if not s.gradium_api_key:
        print("GRADIUM_API_KEY absente")
        return 1
    tts = GradiumTTS(s.gradium_api_key, s.gradium_voice_id_fr)
    pcm = to_pcm24k(await tts.synthesize(PHRASE, "fr"))
    asr = GradiumASR(s.gradium_api_key)
    failed = False
    for n in levels:
        t0 = time.perf_counter()
        results, tts_res = await asyncio.gather(
            asyncio.gather(*(one_asr(asr, pcm) for _ in range(n))),
            tts.synthesize("Ouais ! Le blind test commence, à vos marques !", "fr", 1.0),
        )
        wall = time.perf_counter() - t0
        lat = [r[0] for r in results if r[1] is None]
        errs = [r[1] for r in results if r[1] is not None]
        ok_text = sum(1 for r in results if "blind" in r[2].lower())
        print(
            f"{n} ASR en parallèle + TTS : {len(lat)}/{n} réussies, "
            f"latence médiane {statistics.median(lat):.2f} s, max {max(lat):.2f} s, "
            f"« blind test » compris {ok_text}/{n}, TTS {len(tts_res)} octets, total {wall:.2f} s"
            if lat
            else f"{n} ASR : toutes en échec"
        )
        for e in sorted(set(errs)):
            print("   erreur :", e)
        failed = failed or bool(errs)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main([int(a) for a in sys.argv[1:]] or [3, 6])))
