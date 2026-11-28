"""Services bonus (derrière interrupteurs party.flags) : Statues musicales, Dédicaces, Veto et Chorale."""

from __future__ import annotations

import asyncio
import random
from typing import Any

from .. import protocol as P
from ..party import Client, Party
from .clock import now_ms


class BonusService:
    def __init__(self, party: Party) -> None:
        self.party = party
        self.statues = P.StatuesState()
        self.veto = P.VetoState()
        self._statues_task: asyncio.Task[None] | None = None
        self._last_chorus_ms: int = 0
        self._track_reports: dict[int, list[dict[str, float]]] = {}
        self._track_vetos: dict[int, int] = {}

    # ---------------------------------------------------------------- Statues
    async def start_statues(self) -> None:
        if not self.party.flags.get("statues", True):
            return
        if self._statues_task and not self._statues_task.done():
            self._statues_task.cancel()
        alive = [g.id for g in self.party.active_guests() if g.public.kind != "radio"]
        if not alive:
            return
        self.party.mode = "statues"
        await self.party.broadcast(
            "mode.change",
            P.ModeChange(mode="statues", ambiance=self.party.ambiance, reason="statues"),
        )
        self.statues = P.StatuesState(phase="dancing", round=1, alive=alive, out=[], caught=[])
        await self.party.broadcast("game.statues", P.GameStatues(state=self.statues))
        await self.party.bus.publish("dj.request", {"event": "statues_start", "priority": 2})
        self._statues_task = asyncio.create_task(self._run_statues())

    async def _set_music_frozen(self, frozen: bool) -> None:
        player = self.party.services.get("player")
        if player is not None:
            player.paused = frozen
        amb = self.party.services.get("ambiance")
        restored_vol = float(getattr(amb, "volume", 1.0)) if amb is not None else 1.0
        await self.party.broadcast(
            "player.control",
            P.PlayerControl(
                action="volume", at_server_ts=now_ms(), value=0.0 if frozen else restored_vol
            ),
        )

    async def stop_statues(self) -> None:
        if self._statues_task and not self._statues_task.done():
            self._statues_task.cancel()
        self.statues = P.StatuesState(phase="idle")
        self.party.mode = "party"
        await self._set_music_frozen(False)
        await self.party.broadcast(
            "mode.change",
            P.ModeChange(mode="party", ambiance=self.party.ambiance, reason="statues_end"),
        )
        await self.party.broadcast("game.statues", P.GameStatues(state=self.statues))

    async def _run_statues(self) -> None:
        try:
            for rnd in range(1, 5):
                if len(self.statues.alive) <= 1:
                    break
                self.statues.round = rnd
                self.statues.phase = "dancing"
                self.statues.caught = []
                dance_s = random.uniform(4.5, 7.0)
                self.statues.deadline_ts = now_ms() + int(dance_s * 1000)
                await self._set_music_frozen(False)
                await self.party.broadcast("game.statues", P.GameStatues(state=self.statues))
                await asyncio.sleep(dance_s)

                self.statues.phase = "frozen"
                self.statues.deadline_ts = now_ms() + 3000
                await self._set_music_frozen(True)
                await self.party.broadcast("game.statues", P.GameStatues(state=self.statues))
                await asyncio.sleep(3.0)

            self.statues.phase = "result"
            self.statues.winner_id = self.statues.alive[0] if self.statues.alive else None
            await self._set_music_frozen(False)
            await self.party.broadcast("game.statues", P.GameStatues(state=self.statues))
            await asyncio.sleep(4.0)
            await self.stop_statues()
        except asyncio.CancelledError:
            await self._set_music_frozen(False)
            return

    def on_tick(self, tick: P.StateTick) -> None:
        # 1. Enregistrement pour rapport artiste via la Timeline
        tl = self.party.services.get("timeline")
        playing = getattr(tl, "current", None)
        cur_track: P.TrackInfo | None = getattr(playing, "track", None)
        if cur_track is not None:
            pts = self._track_reports.setdefault(cur_track.id, [])
            if len(pts) < 240:
                pts.append(
                    {
                        "t": round(len(pts) * 0.25, 2),
                        "u": round(float(tick.u), 1),
                        "voice": round(float(tick.v or 0.0), 2),
                    }
                )

        # 2. Détection de mouvement pendant Statues (phase frozen) + coupure son
        if self.statues.phase == "frozen":
            tick.volume = 0.0
        if self.statues.phase == "frozen" and self.statues.alive:
            newly_caught: list[str] = []
            for gid in list(self.statues.alive):
                pg = tick.per_guest.get(gid)
                if pg and pg.energy > 0.35:
                    newly_caught.append(gid)
            if newly_caught:
                for gid in newly_caught:
                    if gid in self.statues.alive:
                        self.statues.alive.remove(gid)
                    if gid not in self.statues.out:
                        self.statues.out.append(gid)
                    if gid not in self.statues.caught:
                        self.statues.caught.append(gid)

        # 3. Chorale
        if self.party.flags.get("chorale", True) and (tick.v or 0.0) >= 0.72:
            ts = now_ms()
            if ts - self._last_chorus_ms > 45_000:
                self._last_chorus_ms = ts
                self.party.log("chorale", "Toute la salle chante en chœur !")

    # ------------------------------------------------------------------ Veto
    async def cast_veto(self, guest_id: str | None) -> None:
        if not self.party.flags.get("veto", True) or not guest_id:
            return
        guest = self.party.guests.get(guest_id)
        if guest is None or guest.jokers <= 0:
            return
        player = self.party.services.get("player")
        cur_track: P.TrackInfo | None = getattr(player, "current_info", None)
        tid = cur_track.id if cur_track else None
        if self.veto.track_id != tid:
            self.veto = P.VetoState(
                votes=[],
                needed=1 if len(self.party.active_guests()) <= 1 else 2,
                track_id=tid,
            )
        if guest_id in self.veto.votes:
            return
        guest.jokers -= 1
        self.veto.votes.append(guest_id)
        await self.party.broadcast("game.veto", P.GameVeto(state=self.veto))
        if len(self.veto.votes) >= self.veto.needed:
            if tid is not None:
                self._track_vetos[tid] = self._track_vetos.get(tid, 0) + 1
            await self.party.bus.publish("dj.request", {"event": "veto", "priority": 2})
            if player is not None:
                player.request_next(guest_id)  # jamais de coupure : à la fin du titre
            self.veto = P.VetoState(votes=[], needed=self.veto.needed, track_id=None)
            await self.party.broadcast("game.veto", P.GameVeto(state=self.veto))

    # ------------------------------------------------------------- Dédicaces
    async def submit_dedication(self, guest_id: str | None, to: str, message: str) -> None:
        if not self.party.flags.get("dedications", True):
            return
        g = self.party.guests.get(guest_id) if guest_id else None
        sender = g.name if g is not None else "La piste"
        info = P.DedicationInfo(
            from_name=sender,
            to=to.strip()[:24] or "tout le monde",
            message=message.strip()[:120],
            ts=now_ms(),
        )
        await self.party.broadcast("game.dedication", P.GameDedication(dedication=info))
        rec = self.party.services.get("recommender")
        if rec is not None:
            rec.add_dedication(info.to)
        await self.party.bus.publish(
            "dj.request", {"event": "dedication", "name": info.to, "priority": 2}
        )

    def track_report(self, track_id: int) -> dict[str, Any]:
        pts = self._track_reports.get(track_id, [])
        avg_u = round(sum(p["u"] for p in pts) / len(pts), 1) if pts else 0.0
        peak_u = round(max((p["u"] for p in pts), default=0.0), 1)
        avg_voice = round(sum(p["voice"] for p in pts) / len(pts), 2) if pts else 0.0
        return {
            "trackId": track_id,
            "samples": len(pts),
            "avgUnisson": avg_u,
            "peakUnisson": peak_u,
            "avgVoice": avg_voice,
            "vetos": self._track_vetos.get(track_id, 0),
            "timeline": pts,
        }


def attach(party: Party) -> BonusService:
    svc = BonusService(party)
    party.services["bonus"] = svc
    party.decorate_tick(svc.on_tick)

    async def on_veto(client: Client | None, _t: str, _data: P.Msg) -> None:
        await svc.cast_veto(client.guest_id if client else None)

    async def on_dedication(client: Client | None, _t: str, data: P.Msg) -> None:
        assert isinstance(data, P.DedicationSubmit)
        await svc.submit_dedication(client.guest_id if client else None, data.to, data.message)

    async def on_bus_cmd(evt: dict[str, Any]) -> None:
        if evt.get("cmd") == "statues.start":
            await svc.start_statues()
        elif evt.get("cmd") == "statues.stop":
            await svc.stop_statues()

    async def on_intent_veto(evt: dict[str, Any]) -> None:
        gid = evt.get("guest_id")
        await svc.cast_veto(str(gid) if gid else None)

    party.on("veto.use", on_veto)
    party.on("dedication.submit", on_dedication)
    party.bus.subscribe("console.command", on_bus_cmd)
    party.bus.subscribe("intent.veto", on_intent_veto)

    def _snap(snap: P.StateSnapshot) -> None:
        snap.statues = svc.statues if svc.statues.phase != "idle" else None
        snap.veto = svc.veto if svc.veto.votes else None

    party.on_snapshot(_snap)
    return svc
