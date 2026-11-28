"""Enregistrement et rejeu de sessions (secours de démo).

Chaque message entrant des invités est écrit, horodaté, dans ``data/sessions/<code>-<date>.jsonl``.
Le rejeu recrée les invités (type « replay ») et réinjecte leurs messages par le même chemin
d'ingestion, à vitesse réelle ou accélérée. Le pouls n'est jamais enregistré (donnée de santé).
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import time
from pathlib import Path
from typing import TYPE_CHECKING, Any, TextIO

import structlog

from .. import protocol as P
from ..settings import SESSIONS_DIR
from .clock import now_ms

if TYPE_CHECKING:
    from ..party import Party

log = structlog.get_logger("recorder")

RECORDED = {
    "sensor.motion",
    "intent.text",
    "voice.vad",
    "game.buzz",
    "game.answer",
    "veto.use",
    "reaction.emoji",
    "dedication.submit",
    "stage.audio",
}


def list_sessions() -> list[dict[str, Any]]:
    SESSIONS_DIR.mkdir(parents=True, exist_ok=True)
    out = []
    for p in sorted(SESSIONS_DIR.glob("*.jsonl"), key=lambda p: p.stat().st_mtime, reverse=True):
        try:
            with p.open(encoding="utf-8") as f:
                head = json.loads(f.readline() or "{}")
            out.append(
                {
                    "file": p.name,
                    "code": head.get("code"),
                    "startedAt": head.get("startedAt"),
                    "guests": len(head.get("guests", [])),
                    "durationS": head.get("durationS"),
                    "sizeKb": round(p.stat().st_size / 1024, 1),
                }
            )
        except (OSError, json.JSONDecodeError):
            continue
    return out


class Recorder:
    def __init__(self, party: Party) -> None:
        self.party = party
        self.file: TextIO | None = None
        self.path: Path | None = None
        self.started = 0
        self.count = 0
        self._replay: asyncio.Task[None] | None = None

    @property
    def recording(self) -> bool:
        return self.file is not None

    def start(self) -> None:
        if self.file:
            return
        SESSIONS_DIR.mkdir(parents=True, exist_ok=True)
        stamp = time.strftime("%Y%m%d-%H%M%S")
        self.path = SESSIONS_DIR / f"{self.party.code}-{stamp}.jsonl"
        self.file = self.path.open("w", encoding="utf-8")
        self.started = now_ms()
        self.count = 0
        header = {
            "kind": "header",
            "code": self.party.code,
            "startedAt": self.started,
            "guests": [
                self._guest_entry(g.public)
                for g in self.party.guests.values()
                if g.public.kind != "radio"
            ],
        }
        self.file.write(json.dumps(header, ensure_ascii=False) + "\n")
        self.party.log("recorder", f"Enregistrement démarré ({self.path.name})")

    def _guest_entry(self, g: P.GuestPublic) -> dict[str, Any]:
        return {
            "id": g.id,
            "name": g.name,
            "deezy": g.deezy.model_dump(by_alias=True) if g.deezy else None,
            "liked": [a.model_dump(by_alias=True) for a in g.liked],
            "hated": g.hated.model_dump(by_alias=True) if g.hated else None,
        }

    def stop(self) -> str | None:
        if not self.file or not self.path:
            return None
        self.file.close()
        self.file = None
        dur = (now_ms() - self.started) / 1000
        # on réécrit l'en-tête avec la durée
        lines = self.path.read_text(encoding="utf-8").splitlines()
        head = json.loads(lines[0])
        head["durationS"] = round(dur, 1)
        lines[0] = json.dumps(head, ensure_ascii=False)
        self.path.write_text("\n".join(lines) + "\n", encoding="utf-8")
        self.party.log("recorder", f"Enregistrement arrêté : {self.count} messages, {dur:.0f} s")
        return self.path.name

    def on_ingest(self, guest_id: str | None, mtype: str, data: P.Msg, ts: int) -> None:
        if not self.file or mtype not in RECORDED:
            return
        if (
            guest_id
            and guest_id in self.party.guests
            and self.party.guests[guest_id].public.kind == "replay"
        ):
            return  # on n'enregistre pas un rejeu
        entry = {
            "t": ts - self.started,
            "g": guest_id,
            "type": mtype,
            "data": data.model_dump(by_alias=True, mode="json"),
        }
        self.file.write(json.dumps(entry, ensure_ascii=False, separators=(",", ":")) + "\n")
        self.count += 1

    def on_joined(self, guest_id: str) -> None:
        if self.file and guest_id in self.party.guests:
            g = self.party.guests[guest_id].public
            entry = {"t": now_ms() - self.started, "kind": "guest", "guest": self._guest_entry(g)}
            self.file.write(json.dumps(entry, ensure_ascii=False) + "\n")

    def on_left(self, guest_id: str) -> None:
        if self.file and guest_id:
            entry = {"t": now_ms() - self.started, "kind": "left", "g": guest_id}
            self.file.write(json.dumps(entry) + "\n")

    # ------------------------------------------------------------------ rejeu
    async def replay(self, file: str, speed: float = 1.0) -> None:
        path = SESSIONS_DIR / Path(file).name
        if not path.exists():
            raise ValueError(f"session introuvable : {file}")
        if self._replay and not self._replay.done():
            self._replay.cancel()
        self._replay = asyncio.create_task(self._run_replay(path, max(0.25, min(8.0, speed))))

    async def stop_replay(self) -> None:
        if self._replay:
            self._replay.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._replay

    async def _run_replay(self, path: Path, speed: float) -> None:
        party = self.party
        lines = path.read_text(encoding="utf-8").splitlines()
        head = json.loads(lines[0])
        mapping: dict[str, str] = {}

        async def add(entry: dict[str, Any]) -> None:
            g = await party.add_guest(entry["name"], kind="replay")
            if entry.get("deezy"):
                g.public.deezy = P.DeezyDNA.model_validate(entry["deezy"])
            g.public.liked = [P.ArtistRef.model_validate(a) for a in entry.get("liked", [])]
            g.liked_ids = [a.id for a in g.public.liked if a.id]
            g.public.onboarded = True
            g.public.sensors = P.SensorState(motion=True, motion_source="sim")
            await party.update_guest(g)
            mapping[entry["id"]] = g.id

        for e in head.get("guests", []):
            await add(e)
        party.log("recorder", f"Rejeu de {path.name} ×{speed:g} ({len(lines) - 1} messages)")
        start = now_ms()
        try:
            for line in lines[1:]:
                entry = json.loads(line)
                if entry.get("kind") == "guest":
                    await add(entry["guest"])
                    continue
                if entry.get("kind") == "left":
                    # l'invité est parti pendant l'enregistrement : il quitte aussi le rejeu
                    left = mapping.pop(str(entry.get("g") or ""), None)
                    if left:
                        await party.remove_guest(left)
                    continue
                due = start + entry["t"] / speed
                delay = (due - now_ms()) / 1000
                if delay > 0:
                    await asyncio.sleep(delay)
                gid = mapping.get(entry.get("g") or "")
                mtype = entry["type"]
                model = P.CLIENT_MESSAGES[mtype]
                data = model.model_validate(entry["data"])
                if isinstance(data, P.SensorMotion) and data.samples:
                    # on recale le lot sur l'horloge actuelle (espacement divisé par la vitesse)
                    last = data.samples[-1][0]
                    now = float(now_ms())
                    data.samples = [
                        (now - (last - x[0]) / speed, x[1], x[2], x[3]) for x in data.samples
                    ]
                if gid:
                    await party.ingest_as(gid, mtype, data)
                elif mtype == "stage.audio" and isinstance(data, P.StageAudio):
                    data.ts = now_ms()
                    await party.dispatch(None, mtype, data)
            party.log("recorder", "Rejeu terminé")
        finally:
            for gid in mapping.values():
                await party.remove_guest(gid)


def attach(party: Party) -> None:
    rec = Recorder(party)
    party.services["recorder"] = rec
    party.on_ingest(rec.on_ingest)

    async def on_joined(evt: dict[str, Any]) -> None:
        rec.on_joined(str(evt.get("guest_id", "")))

    async def on_left(evt: dict[str, Any]) -> None:
        rec.on_left(str(evt.get("guest_id", "")))

    async def on_console(evt: dict[str, Any]) -> None:
        cmd = evt.get("cmd")
        args: dict[str, Any] = dict(evt.get("args") or {})
        try:
            if cmd == "record.start":
                rec.start()
            elif cmd == "record.stop":
                rec.stop()
            elif cmd == "session.replay":
                if args.get("stop"):
                    await rec.stop_replay()
                else:
                    await rec.replay(str(args.get("file", "")), float(args.get("speed", 1.0)))
            else:
                return
            await party.broadcast("state.snapshot", party.snapshot(), roles=("console",))
        except ValueError as exc:
            party.log("recorder", str(exc), "warn")

    async def on_stop(_e: dict[str, Any]) -> None:
        rec.stop()
        await rec.stop_replay()

    def snap(s: P.StateSnapshot) -> None:
        s.recording = rec.recording

    party.bus.subscribe("guest.joined", on_joined)
    party.bus.subscribe("guest.left", on_left)
    party.bus.subscribe("console.command", on_console)
    party.bus.subscribe("party.stopping", on_stop)
    party.on_snapshot(snap)
