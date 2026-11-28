"""Pré-génère les répliques fixes du DJ (sans prénom ni titre) avec le moteur de voix actif.

Passe par la même chaîne que le DJ (ElevenLabs si TTS=elevenlabs, sinon Gradium) et les mêmes
clés de cache : les répliques sont ensuite servies instantanément (data/cache/dj_takes/).
ElevenLabs : une prise ; Gradium : meilleure prise sur N. À relancer après un changement de
voix ou de répliques. Usage (depuis apps/api) :
    uv run python scripts/pregen_dj.py [fr|pt] [prises_gradium=3]
"""

from __future__ import annotations

import asyncio
import sys
import time
from typing import Any

from deezy_api.party import Party
from deezy_api.services.dj_lines import TEMPLATES_FR, TEMPLATES_PT
from deezy_api.services.dj_takes import best_of, cached_take, store_take

LEVELS = (0.8, 1.0)  # paliers « chaud » et « feu »


async def main(lang: str, takes: int) -> None:
    party = Party("0000")
    dj = party.services["dj_voice"]
    engines = dj.tts_engines(lang)
    if not engines:
        print("Aucun moteur de voix configuré (TTS, clés)")
        return
    name, tts = engines[0]
    bank = TEMPLATES_PT if lang == "pt" else TEMPLATES_FR
    lines = sorted({line for group in bank.values() for line in group if "{" not in line})
    jobs = [(line, lvl) for line in lines for lvl in LEVELS]
    slots = asyncio.Semaphore(3)
    done = skipped = failed = 0
    chars = 0
    t0 = time.perf_counter()
    print(f"{lang} · moteur {name} · {len(jobs)} prises à préparer")

    async def one(line: str, lvl: float) -> None:
        nonlocal done, skipped, failed, chars
        key = dj._take_key(name, tts, line, lang, lvl)
        if cached_take(key):
            skipped += 1
            return
        async with slots:
            for attempt in range(3):
                try:

                    async def make(engine: Any = tts) -> bytes:
                        wav: bytes = await engine.synthesize(line, lang, lvl)
                        return wav

                    wav, _ = await best_of(make, takes=1 if name == "elevenlabs" else takes)
                    store_take(key, wav)
                    done += 1
                    chars += len(line)
                    break
                except Exception as exc:
                    if attempt == 2:
                        failed += 1
                        print("échec :", line, type(exc).__name__, flush=True)
                    await asyncio.sleep(2 * (attempt + 1))
        if (done + skipped + failed) % 40 == 0:
            print(
                f"{done + skipped + failed}/{len(jobs)} ({time.perf_counter() - t0:.0f} s)",
                flush=True,
            )

    await asyncio.gather(*(one(line, lvl) for line, lvl in jobs))
    print(
        f"{lang} · {name} : {done} générées, {skipped} déjà en cache, {failed} échecs, "
        f"{chars} caractères, {time.perf_counter() - t0:.0f} s"
    )


if __name__ == "__main__":
    asyncio.run(
        main(
            sys.argv[1] if len(sys.argv) > 1 else "fr", int(sys.argv[2]) if len(sys.argv) > 2 else 3
        )
    )
