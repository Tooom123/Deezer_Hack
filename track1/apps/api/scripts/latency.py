"""Mesure de latence réelle sur le serveur Deezy lancé (make dev), avec le vrai Gradium.

1. capteur → Scène : aller-retour WebSocket (clock.ping/pong) et cadence réelle des state.tick ;
2. bouton « parler au DJ » → réponse : fin d'appui → voice.transcript → dj.say (voix comprise).
Usage (depuis apps/api) : uv run python scripts/latency.py [http://localhost:8000]
"""

from __future__ import annotations

import asyncio
import base64
import io
import itertools
import json
import statistics
import sys
import time
import wave

import httpx
import numpy as np
import websockets

from deezy_api.adapters.gradium import GradiumTTS
from deezy_api.settings import get_settings

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000"
WS = BASE.replace("http", "ws", 1)


def env(mtype: str, data: dict) -> str:  # type: ignore[type-arg]
    return json.dumps({"v": 1, "type": mtype, "ts": int(time.time() * 1000), "data": data})


def pcm24k(wav: bytes) -> bytes:
    with wave.open(io.BytesIO(wav)) as w:
        sr = w.getframerate()
        x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32)
    n = int(len(x) * 24000 / sr)
    return np.interp(np.linspace(0, len(x) - 1, n), np.arange(len(x)), x).astype(np.int16).tobytes()


async def main() -> None:
    code = httpx.post(f"{BASE}/api/parties", json={}).json()["code"]
    async with (
        websockets.connect(f"{WS}/ws/{code}?role=stage") as stage,
        websockets.connect(f"{WS}/ws/{code}?role=guest") as guest,
    ):
        # 1. aller-retour WebSocket + cadence des ticks
        rtts = []
        for i in range(10):
            t0 = time.perf_counter()
            await guest.send(env("clock.ping", {"id": i, "t0": int(time.time() * 1000)}))
            while True:
                m = json.loads(await guest.recv())
                if m["type"] == "clock.pong":
                    rtts.append(1000 * (time.perf_counter() - t0))
                    break
        ticks = []
        t_end = time.perf_counter() + 3
        while time.perf_counter() < t_end:
            m = json.loads(await stage.recv())
            if m["type"] == "state.tick":
                ticks.append(time.perf_counter())
        gaps = [1000 * (b - a) for a, b in itertools.pairwise(ticks)]
        print(
            f"WebSocket aller-retour : médiane {statistics.median(rtts):.1f} ms, max {max(rtts):.1f} ms"
        )
        print(
            f"state.tick vers la Scène : un toutes les {statistics.median(gaps):.0f} ms "
            f"→ capteur → écran ≈ {statistics.median(rtts) / 2 + statistics.median(gaps) / 2:.0f} ms "
            "en moyenne (+ rendu)"
        )

        # 2. bouton parler → transcription → réplique du DJ
        s = get_settings()
        pcm = pcm24k(
            await GradiumTTS(s.gradium_api_key).synthesize("Deezy, passe au titre suivant", "fr")
        )
        chunk = 24000 * 2 // 4  # 250 ms
        parts = [pcm[i : i + chunk] for i in range(0, len(pcm), chunk)]
        for seq, p in enumerate(parts):
            await guest.send(
                env(
                    "voice.audio",
                    {
                        "utterance": "lat1",
                        "purpose": "command",
                        "seq": seq,
                        "sampleRate": 24000,
                        "pcm": base64.b64encode(p).decode(),
                    },
                )
            )
        t_release = time.perf_counter()
        await guest.send(
            env(
                "voice.audio",
                {
                    "utterance": "lat1",
                    "purpose": "command",
                    "seq": len(parts),
                    "sampleRate": 24000,
                    "final": True,
                },
            )
        )
        t_text = t_say = None
        text = ""
        events: asyncio.Queue[tuple[float, dict]] = asyncio.Queue()  # type: ignore[type-arg]

        async def reader(ws) -> None:  # type: ignore[no-untyped-def]
            async for raw in ws:
                await events.put((time.perf_counter(), json.loads(raw)))

        readers = [asyncio.create_task(reader(guest)), asyncio.create_task(reader(stage))]
        deadline = time.perf_counter() + 20
        while time.perf_counter() < deadline and (t_text is None or t_say is None):
            try:
                at, m = await asyncio.wait_for(events.get(), timeout=deadline - time.perf_counter())
            except TimeoutError:
                break
            if m["type"] == "voice.transcript" and t_text is None:
                t_text, text = at, m["data"].get("text", "")
            elif m["type"] == "dj.say" and t_text is not None and t_say is None:
                t_say = at
        for r in readers:
            r.cancel()
        if t_text:
            print(f"fin d'appui → transcription : {t_text - t_release:.2f} s (« {text} »)")
        if t_say:
            print(f"fin d'appui → réplique du DJ (voix Gradium prête) : {t_say - t_release:.2f} s")
        else:
            print("pas de réplique du DJ reçue (commande non reconnue ?)")


asyncio.run(main())
