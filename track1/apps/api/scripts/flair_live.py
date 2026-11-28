"""Vérification réelle du Flair : apprend-il au fil des titres, et le DJ l'annonce-t-il ?

Serveur lancé (make dev). Invités simulés (scénario refrain_synchro), « titre suivant » toutes
les 25 s pour accélérer. Usage (depuis apps/api) : uv run python scripts/flair_live.py [durée_s]
"""

from __future__ import annotations

import asyncio
import json
import sys
import time

import httpx
import websockets

BASE = "http://localhost:8000"
DURATION = float(sys.argv[1]) if len(sys.argv) > 1 else 110.0


def env(mtype: str, data: dict) -> str:  # type: ignore[type-arg]
    return json.dumps({"v": 1, "type": mtype, "ts": int(time.time() * 1000), "data": data})


async def main() -> int:
    code = httpx.post(f"{BASE}/api/parties", json={}).json()["code"]
    flairs: list[tuple[float, str]] = []
    says: list[tuple[float, str]] = []
    tracks: list[str] = []
    t0 = time.perf_counter()
    async with websockets.connect(f"{BASE.replace('http', 'ws')}/ws/{code}?role=console") as ws:
        await ws.send(
            env("console.command", {"cmd": "scenario.run", "args": {"name": "refrain_synchro"}})
        )
        next_skip = 25.0
        while (el := time.perf_counter() - t0) < DURATION:
            if el > next_skip:
                await ws.send(env("console.command", {"cmd": "track.skip", "args": {}}))
                next_skip += 25.0
            try:
                m = json.loads(await asyncio.wait_for(ws.recv(), 1.0))
            except TimeoutError:
                continue
            d = m.get("data") or {}
            if (
                m["type"] == "state.tick"
                and d.get("flair")
                and (not flairs or flairs[-1][1] != d["flair"])
            ):
                flairs.append((el, d["flair"]))
            elif m["type"] == "dj.say":
                says.append((el, d.get("text", "")))
            elif m["type"] == "player.load":
                t = (d.get("track") or {}).get("title")
                if t and t not in tracks:
                    tracks.append(t)
    print(f"titres joués : {len(tracks)} · {', '.join(tracks[:6])}")
    print("encart du Flair au fil de la soirée :")
    for el, f in flairs:
        print(f"  {el:5.0f} s  {f}")
    flair_says = [
        (el, s)
        for el, s in says
        if "flair" in s.lower() or "appris" in s.lower() or "compris" in s.lower()
    ]
    print(f"répliques du DJ : {len(says)}, dont {len(flair_says)} sur le Flair")
    for el, s in flair_says[:4]:
        print(f"  {el:5.0f} s  « {s} »")
    learned = any("j'écoute la salle" not in f for _, f in flairs)
    print("✅ le Flair a appris" if learned else "❌ le Flair n'a rien appris")
    return 0 if learned else 1


sys.exit(asyncio.run(main()))
