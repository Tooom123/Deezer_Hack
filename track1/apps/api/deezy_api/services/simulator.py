"""Simulateur d'invités et scénarios scriptés.

Chaque invité simulé envoie les mêmes messages qu'un vrai téléphone (``sensor.motion`` à 20 Hz
par lots de 5 Hz, ``sensor.hr`` à 1 Hz) via ``Party.ingest_as`` : même chemin d'ingestion.
Le mouvement est un oscillateur couplé : plus ``sync`` est haut, plus l'invité se cale sur la
phase du groupe (et sur le tempo du titre) ; sinon il dérive à son propre tempo.
"""

from __future__ import annotations

import asyncio
import contextlib
import itertools
import math
import random
from dataclasses import dataclass, field
from pathlib import Path
from typing import TYPE_CHECKING, Any

import structlog
import yaml

from .. import protocol as P
from ..settings import SCENARIOS_DIR
from . import deezy as deezy_service
from .clock import now_ms
from .taste import apply_tastes

if TYPE_CHECKING:
    from ..party import Party

log = structlog.get_logger("simulator")

FIRST_NAMES = [
    "Inès", "Lucas", "Camila", "Yanis", "Léa", "Thiago", "Manon", "Sofiane",
    "Chloé", "Rafael", "Jade", "Malik", "Beatriz", "Hugo", "Nina", "Gabriel",
]  # fmt: skip

TASTE_PROFILES: list[tuple[list[str], str]] = [
    (["Angèle", "Dua Lipa", "Daft Punk"], "Jul"),
    (["Orelsan", "Kendrick Lamar", "Stromae"], "ABBA"),
    (["Anitta", "Ludmilla", "Bad Bunny"], "Indochine"),
    (["Justice", "Calvin Harris", "David Guetta"], "Zaz"),
    (["Clara Luciani", "Christine and the Queens", "Angèle"], "Ninho"),
    (["Jorge Ben Jor", "Tim Maia", "Seu Jorge"], "David Guetta"),
    (["Aya Nakamura", "Rihanna", "Beyoncé"], "Arctic Monkeys"),
    (["Queen", "Arctic Monkeys", "Michael Jackson"], "Aya Nakamura"),
]
SHAPES: list[P.Shape] = ["bulle", "haricot", "goutte"]
COLORS = ["#A238FF", "#FF673D", "#96F9F3", "#FCFF60", "#FF8FD8", "#5C7CFF", "#FF3D5A", "#EAD1FF"]

PARAM_KEYS = ("energy", "sync", "hr_coupling")


@dataclass
class SimGuest:
    gid: str
    name: str
    rng: random.Random
    params: dict[str, float] = field(
        default_factory=lambda: {"energy": 0.55, "sync": 0.5, "hr_coupling": 0.5}
    )
    phase: float = 0.0  # en temps
    tempo_dev: float = 0.0
    hr_base: float = 72.0
    hr_walk: float = 0.0
    last_sample_ts: float = 0.0


@dataclass
class Keyframe:
    at: float
    all: dict[str, float]
    guests: dict[str, dict[str, float]]
    room: dict[str, float]


@dataclass
class Scenario:
    name: str
    title: str
    description: str
    duration: float
    guests: list[dict[str, Any]]
    keyframes: list[Keyframe]
    events: list[dict[str, Any]]
    loop: bool = False

    @staticmethod
    def load(path: Path) -> Scenario:
        d = yaml.safe_load(path.read_text(encoding="utf-8"))
        kfs = [
            Keyframe(
                at=float(k.get("at", 0)),
                all=dict(k.get("all", {})),
                guests={str(n): dict(v) for n, v in (k.get("guests") or {}).items()},
                room=dict(k.get("room", {})),
            )
            for k in d.get("timeline", [])
        ]
        kfs.sort(key=lambda k: k.at)
        return Scenario(
            name=path.stem,
            title=str(d.get("title", path.stem)),
            description=str(d.get("description", "")),
            duration=float(d.get("duration", kfs[-1].at if kfs else 60)),
            guests=list(d.get("guests", [])),
            keyframes=kfs,
            events=sorted(d.get("events", []), key=lambda e: float(e.get("at", 0))),
            loop=bool(d.get("loop", False)),
        )

    def params_at(self, t: float, name: str, defaults: dict[str, float]) -> dict[str, float]:
        """Paramètres d'un invité à l'instant t (interpolation linéaire entre images clés)."""
        out = dict(defaults)
        timeline: list[tuple[float, dict[str, float]]] = []
        acc = dict(defaults)
        for k in self.keyframes:
            acc = {**acc, **k.all, **k.guests.get(name, {})}
            timeline.append((k.at, dict(acc)))
        if not timeline:
            return out
        if t <= timeline[0][0]:
            return timeline[0][1]
        for (t0, a), (t1, b) in itertools.pairwise(timeline):
            if t0 <= t <= t1:
                f = 0.0 if t1 == t0 else (t - t0) / (t1 - t0)
                return {
                    k: a.get(k, 0.0) + (b.get(k, 0.0) - a.get(k, 0.0)) * f for k in set(a) | set(b)
                }
        return timeline[-1][1]

    def room_at(self, t: float) -> dict[str, float]:
        acc: dict[str, float] = {}
        timeline: list[tuple[float, dict[str, float]]] = []
        for k in self.keyframes:
            acc = {**acc, **k.room}
            timeline.append((k.at, dict(acc)))
        if not timeline or not timeline[-1][1]:
            return {}
        if t <= timeline[0][0]:
            return timeline[0][1]
        for (t0, a), (t1, b) in itertools.pairwise(timeline):
            if t0 <= t <= t1:
                f = 0.0 if t1 == t0 else (t - t0) / (t1 - t0)
                return {
                    k: a.get(k, 0.0) + (b.get(k, 0.0) - a.get(k, 0.0)) * f for k in set(a) | set(b)
                }
        return timeline[-1][1]


def list_scenarios() -> list[dict[str, Any]]:
    out = []
    for p in sorted(SCENARIOS_DIR.glob("*.yaml")):
        try:
            sc = Scenario.load(p)
            out.append(
                {
                    "name": sc.name,
                    "title": sc.title,
                    "description": sc.description,
                    "duration": sc.duration,
                    "guests": len(sc.guests),
                }
            )
        except Exception:
            log.exception("scenario.invalid", path=str(p))
    return out


class Simulator:
    def __init__(self, party: Party) -> None:
        self.party = party
        self.sims: dict[str, SimGuest] = {}
        self.scenario: Scenario | None = None
        self.scenario_start = 0.0
        self._events_done: set[int] = set()
        self._task: asyncio.Task[None] | None = None
        self._rng = random.Random(party.code)
        self.arousal_phase = self._rng.random() * 10

    # ---------------------------------------------------------------- invités
    def _free_name(self) -> str:
        used = {g.name for g in self.party.guests.values()}
        for n in FIRST_NAMES:
            if n not in used:
                return n
        return f"Invité {len(used) + 1}"

    async def add(
        self,
        name: str | None = None,
        liked: list[str] | None = None,
        hated: str | None = None,
        shape: P.Shape | None = None,
        color: str | None = None,
        params: dict[str, float] | None = None,
    ) -> str:
        if len(self.sims) >= 8:
            raise ValueError("8 invités simulés au maximum")
        idx = len(self.party.guests)
        nm = name or self._free_name()
        g = await self.party.add_guest(nm, kind="sim")
        rng = random.Random(f"{self.party.code}-{g.id}")
        prof_liked, prof_hated = TASTE_PROFILES[idx % len(TASTE_PROFILES)]
        sim = SimGuest(
            gid=g.id,
            name=nm,
            rng=rng,
            phase=rng.random(),
            tempo_dev=rng.uniform(0.07, 0.16) * rng.choice([-1, 1]),
            hr_base=rng.uniform(66, 82),
        )
        if params:
            sim.params.update(params)
        self.sims[g.id] = sim
        g.public.sensors = P.SensorState(motion=True, hr=True, motion_source="sim", hr_source="sim")
        g.public.deezy = deezy_service.compute_dna(
            g.id,
            liked or prof_liked,
            [],
            shape or SHAPES[idx % 3],
            color or COLORS[idx % len(COLORS)],
        )
        g.public.deezy.character = deezy_service.least_used_character(self.party, g)
        g.public.liked = [P.ArtistRef(name=n) for n in (liked or prof_liked)]
        g.public.hated = P.ArtistRef(name=hated or prof_hated)
        g.public.onboarded = True
        await self.party.update_guest(g)
        # Les goûts se résolvent sur le catalogue en tâche de fond : le scénario démarre sans attendre.
        asyncio.get_running_loop().create_task(
            self._resolve_tastes(g.id, list(g.public.liked), g.public.hated)
        )
        self._ensure_loop()
        return g.id

    async def _resolve_tastes(
        self, gid: str, liked: list[P.ArtistRef], hated: P.ArtistRef | None
    ) -> None:
        g = self.party.guests.get(gid)
        if g is None:
            return
        shape = g.public.deezy.shape if g.public.deezy else None
        primary = g.public.deezy.primary if g.public.deezy else None
        try:
            await apply_tastes(self.party, g, liked, hated)
        except Exception:
            log.exception("simulator.tastes_failed", guest=g.name)
        if g.public.deezy:
            if shape:
                g.public.deezy.shape = shape
            if primary:
                g.public.deezy.primary = primary
        await self.party.update_guest(g)

    async def remove(self, gid: str) -> None:
        self.sims.pop(gid, None)
        await self.party.remove_guest(gid)

    async def clear(self) -> None:
        for gid in list(self.sims):
            await self.remove(gid)

    # -------------------------------------------------------------- scénarios
    async def run_scenario(self, name: str) -> None:
        path = SCENARIOS_DIR / f"{Path(name).stem}.yaml"
        if not path.exists():
            raise ValueError(f"scénario inconnu : {name}")
        await self.stop_scenario(clear=True)
        sc = Scenario.load(path)
        self.scenario = sc
        self._events_done = set()
        for spec in sc.guests:
            await self.add(
                name=spec.get("name"),
                liked=spec.get("liked"),
                hated=spec.get("hated"),
                shape=spec.get("shape"),
                color=spec.get("color"),
            )
        self.scenario_start = now_ms() / 1000.0
        self.party.log(
            "scenario", f"Scénario « {sc.title} » lancé ({len(sc.guests)} invités simulés)"
        )
        await self.party.bus.publish("scenario.started", {"name": sc.name})
        self._ensure_loop()

    async def stop_scenario(self, clear: bool = False) -> None:
        if self.scenario:
            self.party.log("scenario", f"Scénario « {self.scenario.title} » arrêté")
            self.scenario = None
            await self.party.bus.publish("scenario.stopped", {})
        if clear:
            await self.clear()

    def scenario_time(self) -> float:
        return now_ms() / 1000.0 - self.scenario_start

    # ----------------------------------------------------------------- boucle
    def _ensure_loop(self) -> None:
        if self._task is None or self._task.done():
            self._task = asyncio.create_task(self._loop(), name=f"sim-{self.party.code}")

    async def stop(self) -> None:
        if self._task:
            self._task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._task

    async def _loop(self) -> None:
        last_hr = 0.0
        last_room = 0.0
        while self.sims or self.scenario:
            t0 = now_ms()
            try:
                if self.scenario:
                    await self._apply_scenario()
                await self._emit_motion(t0)
                if t0 - last_hr >= 1000:
                    last_hr = t0
                    await self._emit_hr(t0)
                if t0 - last_room >= 500:
                    last_room = t0
                    self._emit_room(t0)
            except Exception:
                log.exception("simulator.tick_failed")
            await asyncio.sleep(max(0.0, 0.2 - (now_ms() - t0) / 1000.0))

    async def _apply_scenario(self) -> None:
        sc = self.scenario
        assert sc is not None
        t = self.scenario_time()
        if t > sc.duration:
            if sc.loop:
                self.scenario_start = now_ms() / 1000.0
                self._events_done = set()
                t = 0.0
            else:
                self.party.log("scenario", f"Scénario « {sc.title} » terminé")
                self.scenario = None
                await self.party.bus.publish("scenario.stopped", {})
                return
        for sim in self.sims.values():
            p = sc.params_at(t, sim.name, sim.params)
            sim.params.update({k: float(v) for k, v in p.items() if k in PARAM_KEYS})
        for i, ev in enumerate(sc.events):
            if i not in self._events_done and float(ev.get("at", 0)) <= t:
                self._events_done.add(i)
                await self._fire(ev)

    async def _fire(self, ev: dict[str, Any]) -> None:
        action = str(ev.get("action", ""))
        gname = ev.get("guest")
        sim = next((s for s in self.sims.values() if s.name == gname), None) if gname else None
        if action == "intent" and sim:
            await self.party.ingest_as(
                sim.gid,
                "intent.text",
                P.IntentText(text=str(ev.get("text", "")), source="ptt", ts=now_ms()),
            )
        elif action == "say":
            await self.party.bus.publish(
                "dj.request", {"event": ev.get("event", "custom"), "text": ev.get("text")}
            )
        elif action == "answer" and sim:
            await self.party.bus.publish(
                "sim.answer",
                {
                    "guest_id": sim.gid,
                    "correct": bool(ev.get("correct", True)),
                    "delay": float(ev.get("delay", 1.0)),
                },
            )
        elif action == "veto" and sim:
            await self.party.ingest_as(sim.gid, "veto.use", P.VetoUse())
        elif action == "reaction" and sim:
            await self.party.ingest_as(
                sim.gid, "reaction.emoji", P.ReactionEmoji(emoji=str(ev.get("emoji", "🔥")))
            )
        elif action == "dedication" and sim:
            await self.party.ingest_as(
                sim.gid,
                "dedication.submit",
                P.DedicationSubmit(to=str(ev.get("to", "")), message=str(ev.get("text", ""))),
            )
        elif action == "log":
            self.party.log("scenario", str(ev.get("text", "")))
        else:
            await self.party.bus.publish("scenario.event", dict(ev))

    async def _emit_motion(self, now: float) -> None:
        tl = self.party.services["timeline"]
        for sim in list(self.sims.values()):
            if sim.gid not in self.party.guests:
                continue
            start = (
                max(sim.last_sample_ts + 50.0, now - 250.0) if sim.last_sample_ts else now - 200.0
            )
            samples: list[tuple[float, float, float, float]] = []
            t = start
            while t <= now:
                grid = tl.grid_at(t)
                grid_key = (grid.start_ms, grid.first_beat, grid.period)
                if grid_key != getattr(sim, "_last_grid_key", None):
                    sim._last_grid_key = grid_key  # type: ignore[attr-defined]
                    k = max(0.0, min(1.0, sim.params["sync"]))
                    group = ((t - grid.start_ms) / 1000.0 - grid.first_beat) / grid.period
                    diff = ((group - sim.phase + 0.5) % 1.0) - 0.5
                    sim.phase += diff * (k**2)
                samples.append(self._sample(sim, t, grid))
                t += 50.0
            if samples:
                sim.last_sample_ts = samples[-1][0]
                await self.party.ingest_as(
                    sim.gid, "sensor.motion", P.SensorMotion(hz=20, gravity=False, samples=samples)
                )

    def _sample(self, sim: SimGuest, t: float, grid: Any) -> tuple[float, float, float, float]:
        e = max(0.0, min(1.0, sim.params["energy"]))
        k = max(0.0, min(1.0, sim.params["sync"]))
        dt = 0.05
        # oscillateur couplé : tempo propre si peu synchro, attiré par la phase du groupe sinon
        tempo = 1.0 + sim.tempo_dev * (1.0 - k) ** 1.5
        sim.phase += dt / grid.period * tempo
        group = ((t - grid.start_ms) / 1000.0 - grid.first_beat) / grid.period
        diff = ((group - sim.phase + 0.5) % 1.0) - 0.5
        sim.phase += diff * 0.35 * k**2
        frac = sim.phase % 1.0
        amp = 0.4 + 5.6 * e
        noise = 0.15 + 0.9 * (1.0 - k) * e
        y = amp * math.exp(-frac * 6.0) + sim.rng.gauss(0, noise)
        x = 0.35 * amp * math.sin(2 * math.pi * frac) * (0.4 + e) + sim.rng.gauss(0, noise)
        z = sim.rng.gauss(0, noise)
        return (round(t), round(x, 3), round(y, 3), round(z, 3))

    async def _emit_hr(self, now: float) -> None:
        ts = now / 1000.0
        # « excitation » commune de la salle : c'est elle que les pouls couplés partagent
        arousal = 6.0 * math.sin(2 * math.pi * ts / 17.0 + self.arousal_phase) + 3.0 * math.sin(
            2 * math.pi * ts / 6.5
        )
        for sim in list(self.sims.values()):
            if sim.gid not in self.party.guests:
                continue
            c = max(0.0, min(1.0, sim.params.get("hr_coupling", sim.params["sync"])))
            sim.hr_walk = 0.85 * sim.hr_walk + sim.rng.gauss(0, 2.2)
            bpm = (
                sim.hr_base
                + 32.0 * sim.params["energy"]
                + c * arousal
                + (1 - c) * sim.hr_walk * 2.0
            )
            await self.party.ingest_as(
                sim.gid,
                "sensor.hr",
                P.SensorHr(ts=now, bpm=round(bpm, 1), rr=[round(60000 / bpm)], source="sim"),
            )

    def _emit_room(self, now: float) -> None:
        eng = self.party.services.get("unisson")
        if eng is None or not self.sims:
            return
        room = self.scenario.room_at(self.scenario_time()) if self.scenario else {}
        mean_e = sum(s.params["energy"] for s in self.sims.values()) / len(self.sims)
        level = room.get("level", 0.3 + 0.5 * mean_e)
        speech = room.get("speech", max(0.05, 0.7 - mean_e))
        chorus = room.get("chorus", 0.0)
        jitter = self._rng.uniform(-0.04, 0.04)
        eng.add_voice(int(now), level + jitter, speech, max(0.0, chorus + jitter))

    def set_params(self, gid: str, params: dict[str, float]) -> None:
        if gid in self.sims:
            self.sims[gid].params.update(
                {k: float(v) for k, v in params.items() if k in PARAM_KEYS}
            )


def attach(party: Party) -> None:
    sim = Simulator(party)
    party.services["simulator"] = sim

    async def on_console(evt: dict[str, Any]) -> None:
        cmd = evt.get("cmd")
        args: dict[str, Any] = dict(evt.get("args") or {})
        try:
            if cmd == "sim.add":
                n = max(1, min(8, int(args.get("count", 1))))
                for _ in range(n):
                    if len(sim.sims) >= 8:
                        break
                    await sim.add(params=args.get("params"))
            elif cmd == "sim.remove":
                await sim.remove(str(args.get("guestId", "")))
            elif cmd == "sim.clear":
                await sim.stop_scenario(clear=True)
            elif cmd == "sim.params":
                sim.set_params(str(args.get("guestId", "")), dict(args.get("params") or {}))
            elif cmd == "scenario.run":
                await sim.run_scenario(str(args.get("name", "")))
            elif cmd == "scenario.stop":
                await sim.stop_scenario(clear=bool(args.get("clear", False)))
        except ValueError as exc:
            party.log("simulator", str(exc), "warn")

    async def on_stop(_evt: dict[str, Any]) -> None:
        await sim.stop()

    def snap(s: P.StateSnapshot) -> None:
        s.scenario = sim.scenario.name if sim.scenario else None

    party.bus.subscribe("console.command", on_console)
    party.bus.subscribe("party.stopping", on_stop)
    party.on_snapshot(snap)
