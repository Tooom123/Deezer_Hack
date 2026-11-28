"""Pré-génère les répliques fixes du DJ (sans prénom ni titre), meilleure prise sur N.

Servies ensuite instantanément par DjVoice (cache data/cache/dj_takes/). À relancer après un
changement de voix ou de répliques. Usage (depuis apps/api) :
    uv run python scripts/pregen_dj.py [fr|pt] [prises=3]
"""

from __future__ import annotations

import asyncio
import statistics
import sys
import time

from deezy_api.adapters.gradium import GradiumTTS, prosody_for
from deezy_api.services.dj_lines import TEMPLATES_FR, TEMPLATES_PT
from deezy_api.services.dj_takes import best_of, cached_take, store_take, take_key
from deezy_api.settings import get_settings

LEVELS = (0.8, 1.0)  # paliers « chaud » et « feu » (energy_level)


async def main(lang: str, takes: int) -> None:
    s = get_settings()
    tts = GradiumTTS(s.gradium_api_key, s.gradium_voice_id_fr, s.gradium_voice_id_pt)
    bank = TEMPLATES_PT if lang == "pt" else TEMPLATES_FR
    lines = sorted({line for lines in bank.values() for line in lines if "{" not in line})
    jobs = [(line, lvl) for line in lines for lvl in LEVELS]
    slots = asyncio.Semaphore(2)  # 2 répliques × N prises en parallèle
    done = skipped = 0
    scores: list[float] = []
    t0 = time.perf_counter()

    async def one(line: str, lvl: float) -> None:
        nonlocal done, skipped
        key = take_key(tts.voice_for(lang), "default", line, prosody_for(lvl))
        if cached_take(key):
            skipped += 1
            return
        async with slots:
            for attempt in range(3):
                try:
                    wav, score = await best_of(lambda: tts.synthesize(line, lang, lvl), takes=takes)
                    store_take(key, wav)
                    scores.append(score)
                    done += 1
                    break
                except Exception as exc:
                    if attempt == 2:
                        print("échec :", line, type(exc).__name__, flush=True)
                    await asyncio.sleep(2 * (attempt + 1))
        if (done + skipped) % 20 == 0:
            print(f"{done + skipped}/{len(jobs)} ({time.perf_counter() - t0:.0f} s)", flush=True)

    await asyncio.gather(*(one(line, lvl) for line, lvl in jobs))
    med = statistics.median(scores) if scores else 0
    print(f"{lang} : {done} générées, {skipped} déjà en cache, intensité médiane {med:.2f}")


if __name__ == "__main__":
    asyncio.run(
        main(
            sys.argv[1] if len(sys.argv) > 1 else "fr", int(sys.argv[2]) if len(sys.argv) > 2 else 3
        )
    )
