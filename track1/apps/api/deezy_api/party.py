"""Une soirée Deezy : clients connectés, invités, services et boucle de tick à 4 Hz."""

from __future__ import annotations

import asyncio
import contextlib
import json
import secrets
from collections import deque
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any

import structlog

from . import protocol as P
from .bus import EventBus
from .services.clock import now_ms
from .settings import get_settings

if TYPE_CHECKING:
    from .services.sensors import SensorStore

log = structlog.get_logger("party")

TICK_HZ = 4
TICK_S = 1.0 / TICK_HZ

DEFAULT_FLAGS: dict[str, bool] = {
    "blindtest": True,
    "ambiance_auto": True,
    "dropout": True,
    "wake_word": True,
    "statues": True,
    "dedications": True,
    "veto": True,
    "chorale": True,
    "fredonne": True,
    "bilingual": True,
    "artist_report": True,
    "dj_voice": True,
    "hr": False,
    # mix vivant : la salle pilote les couches du morceau (extraits seulement) ; coupé par défaut
    "live_mix": False,
}

SendFn = Callable[[str], Awaitable[None]]


@dataclass
class Client:
    id: str
    role: P.Role
    send_text: SendFn
    guest_id: str | None = None
    queue: asyncio.Queue[str] = field(default_factory=lambda: asyncio.Queue(maxsize=256))
    writer: asyncio.Task[None] | None = None
    rtt_ms: float | None = None
    last_seen: int = 0

    def push(self, text: str) -> None:
        if self.queue.full():
            with contextlib.suppress(asyncio.QueueEmpty):
                self.queue.get_nowait()  # on sacrifie le plus ancien (ticks)
        self.queue.put_nowait(text)

    async def run_writer(self) -> None:
        while True:
            text = await self.queue.get()
            try:
                await self.send_text(text)
            except Exception:
                return


@dataclass
class Guest:
    public: P.GuestPublic
    jokers: int = 2
    xp_sync_s: float = 0.0
    last_hr: float | None = None
    genres: list[str] = field(default_factory=list)
    liked_ids: list[int] = field(default_factory=list)
    hated_id: int | None = None
    related_ids: set[int] = field(default_factory=set)
    score: int = 0

    @property
    def id(self) -> str:
        return self.public.id

    @property
    def name(self) -> str:
        return self.public.name


Handler = Callable[[Client | None, str, P.Msg], Awaitable[None]]


class Party:
    def __init__(self, code: str, host_name: str | None = None) -> None:
        self.settings = get_settings()
        self.code = code
        self.host_name = host_name
        self.title: str | None = None
        self.created_at = now_ms()
        self.bus = EventBus()
        self.lang: P.Lang = "fr"
        self.flags: dict[str, bool] = dict(DEFAULT_FLAGS)
        self.clients: dict[str, Client] = {}
        self.guests: dict[str, Guest] = {}
        self.mode: P.Mode = "party"
        self.ambiance: P.Ambiance = "apero"
        self.log_entries: deque[P.LogEntry] = deque(maxlen=200)
        self.last_tick: P.StateTick | None = None
        self._tick_task: asyncio.Task[None] | None = None
        self._handlers: dict[str, Handler] = {}
        self._tick_hooks: list[Callable[[int], Awaitable[None]]] = []
        self._snapshot_hooks: list[Callable[[P.StateSnapshot], None]] = []
        self._ingest_hooks: list[Callable[[str | None, str, P.Msg, int], None]] = []
        self.tick_count = 0
        self._ghosts: dict[str, Client] = {}
        self.sensors: SensorStore
        self.services: dict[str, Any] = {}
        self.tick_builder: Callable[[int], P.StateTick] | None = None
        self._tick_decorators: list[Callable[[P.StateTick], None]] = []
        self._register_core_handlers()
        self._init_services()

    # ------------------------------------------------------------------ cycle
    def _init_services(self) -> None:
        """Branche les services (chaque module ajoute ses handlers et hooks)."""
        from .services import wiring

        wiring.attach_all(self)

    async def start(self) -> None:
        if self._tick_task is None:
            self._tick_task = asyncio.create_task(self._tick_loop(), name=f"tick-{self.code}")
            await self.bus.publish("party.started", {"code": self.code})

    async def stop(self) -> None:
        await self.bus.publish("party.stopping", {"code": self.code})
        if self._tick_task is not None:
            self._tick_task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._tick_task
            self._tick_task = None
        for c in list(self.clients.values()):
            if c.writer:
                c.writer.cancel()

    # ------------------------------------------------------------ extensions
    def on(self, mtype: str, handler: Handler) -> None:
        self._handlers[mtype] = handler

    def on_tick(self, hook: Callable[[int], Awaitable[None]]) -> None:
        self._tick_hooks.append(hook)

    def decorate_tick(self, fn: Callable[[P.StateTick], None]) -> None:
        self._tick_decorators.append(fn)

    def on_snapshot(self, hook: Callable[[P.StateSnapshot], None]) -> None:
        self._snapshot_hooks.append(hook)

    def on_ingest(self, hook: Callable[[str | None, str, P.Msg, int], None]) -> None:
        self._ingest_hooks.append(hook)

    # --------------------------------------------------------------- clients
    async def connect(self, role: P.Role, send_text: SendFn, guest_id: str | None) -> Client:
        client = Client(id=secrets.token_hex(4), role=role, send_text=send_text, guest_id=guest_id)
        client.writer = asyncio.create_task(client.run_writer())
        client.last_seen = now_ms()
        self.clients[client.id] = client
        return client

    async def disconnect(self, client: Client) -> None:
        self.clients.pop(client.id, None)
        if client.writer:
            client.writer.cancel()
        gid = client.guest_id
        if gid and gid in self.guests and not self._guest_has_client(gid):
            g = self.guests[gid]
            g.public.connected = False
            await self.broadcast("guest.updated", P.GuestUpdated(guest=g.public))
            self.log("guest", f"{g.name} s'est déconnecté")
            await self.bus.publish("guest.disconnected", {"guest_id": gid})

    def _guest_has_client(self, guest_id: str) -> bool:
        return any(c.guest_id == guest_id for c in self.clients.values())

    # ----------------------------------------------------------- messagerie
    def _encode(self, mtype: str, data: P.Msg | dict[str, Any]) -> str:
        return json.dumps(P.envelope(mtype, data, now_ms()), separators=(",", ":"))

    async def send(self, client: Client, mtype: str, data: P.Msg | dict[str, Any]) -> None:
        client.push(self._encode(mtype, data))

    async def broadcast(
        self,
        mtype: str,
        data: P.Msg | dict[str, Any],
        roles: tuple[P.Role, ...] | None = None,
        guest_ids: set[str] | None = None,
    ) -> None:
        text = self._encode(mtype, data)
        for c in list(self.clients.values()):
            if roles is not None and c.role not in roles:
                continue
            if guest_ids is not None and c.guest_id not in guest_ids:
                continue
            c.push(text)
        await self.bus.publish(f"out.{mtype}", {"data": data})

    async def send_guest(self, guest_id: str, mtype: str, data: P.Msg | dict[str, Any]) -> None:
        await self.broadcast(mtype, data, guest_ids={guest_id})

    def log(self, kind: str, text: str, level: str = "info") -> None:
        lvl: Any = level if level in ("info", "warn", "error") else "info"
        entry = P.LogEntry(ts=now_ms(), level=lvl, kind=kind, text=text)
        self.log_entries.append(entry)
        log.info("party.event", code=self.code, kind=kind, text=text)
        text_msg = self._encode("console.log", P.ConsoleLog(entries=[entry]))
        for c in self.clients.values():
            if c.role == "console":
                c.push(text_msg)

    async def handle_raw(self, client: Client, raw: str) -> None:
        try:
            mtype, data = P.parse_client(raw)
        except P.ProtocolError as exc:
            await self.send(client, "error", P.ErrorMsg(code=exc.code, message=str(exc)))
            return
        client.last_seen = now_ms()
        await self.dispatch(client, mtype, data)

    async def dispatch(self, client: Client | None, mtype: str, data: P.Msg) -> None:
        """Point d'entrée unique : vrais téléphones, invités simulés et rejeu passent ici."""
        guest_id = client.guest_id if client else None
        ts = now_ms()
        for hook in self._ingest_hooks:
            hook(guest_id, mtype, data, ts)
        handler = self._handlers.get(mtype)
        if handler is None:
            return
        try:
            await handler(client, mtype, data)
        except Exception as exc:
            log.exception("party.handler_failed", type=mtype)
            self.log("error", f"{mtype} : {exc}", "error")

    async def ingest_as(self, guest_id: str, mtype: str, data: P.Msg) -> None:
        """Injecte un message comme s'il venait du téléphone de ``guest_id``."""
        ghost = self._ghosts.get(guest_id)
        if ghost is None:
            ghost = Client(
                id=f"sim-{guest_id}", role="guest", send_text=_noop_send, guest_id=guest_id
            )
            self._ghosts[guest_id] = ghost
        await self.dispatch(ghost, mtype, data)

    # --------------------------------------------------------------- invités
    def new_guest_id(self) -> str:
        return "g" + secrets.token_hex(4)

    async def add_guest(
        self,
        name: str,
        kind: P.GuestKind = "real",
        guest_id: str | None = None,
        deezy_id: str | None = None,
    ) -> Guest:
        gid = guest_id or self.new_guest_id()
        if gid in self.guests:
            g = self.guests[gid]
            was_connected = g.public.connected
            g.public.connected = True
            if name:
                g.public.name = name
            await self.broadcast("guest.updated", P.GuestUpdated(guest=g.public))
            if not was_connected:
                self.log("guest", f"{g.name} est de retour")
            return g
        g = Guest(
            public=P.GuestPublic(
                id=gid,
                name=name.strip()[:24] or "Invité",
                kind=kind,
                deezy_id=deezy_id,
                joined_at=now_ms(),
            )
        )
        self.guests[gid] = g
        await self.broadcast("guest.joined", P.GuestJoined(guest=g.public))
        self.log("guest", f"{g.name} a rejoint la soirée" + (" (simulé)" if kind == "sim" else ""))
        await self.bus.publish("guest.joined", {"guest_id": gid})
        return g

    async def remove_guest(self, guest_id: str) -> None:
        g = self.guests.pop(guest_id, None)
        if g is None:
            return
        await self.broadcast("guest.left", P.GuestLeft(guest_id=guest_id))
        self.log("guest", f"{g.name} a quitté la soirée")
        await self.bus.publish("guest.left", {"guest_id": guest_id})

    async def update_guest(self, g: Guest) -> None:
        await self.broadcast("guest.updated", P.GuestUpdated(guest=g.public))

    def active_guests(self) -> list[Guest]:
        return [g for g in self.guests.values() if g.public.connected and g.public.kind != "radio"]

    # ------------------------------------------------------------- handlers
    def _register_core_handlers(self) -> None:
        self.on("hello", self._on_hello)
        self.on("clock.ping", self._on_ping)
        self.on("console.command", self._on_console_core)

    async def _on_hello(self, client: Client | None, _t: str, data: P.Msg) -> None:
        assert isinstance(data, P.Hello) and client is not None
        client.role = data.role
        if data.lang:
            self.lang = data.lang if data.role == "stage" else self.lang
        if data.role in ("guest", "radio"):
            gid = data.guest_id or client.guest_id or None
            kind: P.GuestKind = "radio" if data.role == "radio" else "real"
            g = await self.add_guest(
                data.name or "", kind=kind, guest_id=gid, deezy_id=data.deezy_id
            )
            client.guest_id = g.id
            if data.deezy_id and not g.public.deezy_id:
                g.public.deezy_id = data.deezy_id[:24]
            await self.bus.publish("guest.hello", {"guest_id": g.id})
        await self.send(
            client,
            "hello.ack",
            P.HelloAck(
                client_id=client.id, role=client.role, guest_id=client.guest_id, server_ts=now_ms()
            ),
        )
        await self.send(client, "state.snapshot", self.snapshot())
        await self.bus.publish("client.hello", {"client_id": client.id, "role": client.role})

    async def _on_ping(self, client: Client | None, _t: str, data: P.Msg) -> None:
        assert isinstance(data, P.ClockPing)
        if client is None:
            return
        t1 = float(now_ms())
        await self.send(client, "clock.pong", P.ClockPong(t0=data.t0, t1=t1, t2=float(now_ms())))

    async def _on_console_core(self, client: Client | None, _t: str, data: P.Msg) -> None:
        assert isinstance(data, P.ConsoleCommand)
        if data.cmd == "flag.set":
            key = str(data.args.get("flag", ""))
            if key in self.flags:
                self.flags[key] = bool(data.args.get("value"))
                await self.broadcast("flags.update", P.FlagsUpdate(flags=self.flags))
                self.log("flag", f"{key} → {'activé' if self.flags[key] else 'désactivé'}")
        elif data.cmd == "lang.set":
            lang = data.args.get("lang")
            if lang in ("fr", "pt"):
                await self.set_lang(lang)
        elif data.cmd == "guest.kick":
            await self.remove_guest(str(data.args.get("guestId", "")))
        await self.bus.publish("console.command", {"cmd": data.cmd, "args": data.args})

    async def set_lang(self, lang: P.Lang) -> None:
        if self.lang == lang:
            return
        self.lang = lang
        await self.broadcast("lang.change", P.LangChange(lang=lang))
        self.log("lang", "Soirée en portugais" if lang == "pt" else "Soirée en français")
        await self.bus.publish("lang.changed", {"lang": lang})

    # ------------------------------------------------------------- snapshot
    def adapters(self) -> list[P.AdapterInfo]:
        from .adapters import registry as adapters_registry

        return adapters_registry.describe(self.settings)

    def snapshot(self) -> P.StateSnapshot:
        snap = P.StateSnapshot(
            party=P.PartyInfo(
                code=self.code,
                created_at=self.created_at,
                lang=self.lang,
                host_name=self.host_name,
                title=self.title,
                public_url=self.settings.reachable_url(),
                flags=self.flags,
                adapters=self.adapters(),
                demo_mode=self.settings.demo_mode,
            ),
            guests=[g.public for g in self.guests.values()],
            mode=self.mode,
            ambiance=self.ambiance,
            log=list(self.log_entries)[-60:],
        )
        for hook in self._snapshot_hooks:
            hook(snap)
        return snap

    # ----------------------------------------------------------------- tick
    async def _tick_loop(self) -> None:
        loop = asyncio.get_running_loop()
        next_t = loop.time()
        while True:
            next_t += TICK_S
            try:
                await self.tick()
            except Exception:
                log.exception("party.tick_failed", code=self.code)
            delay = next_t - loop.time()
            if delay < -1.0:  # on a pris trop de retard : on se recale
                next_t = loop.time()
                delay = 0
            await asyncio.sleep(max(0.0, delay))

    async def tick(self) -> None:
        ts = now_ms()
        self.tick_count += 1
        for hook in self._tick_hooks:
            await hook(ts)
        tick = (
            self.tick_builder(ts)
            if self.tick_builder
            else P.StateTick(ts=ts, u=0.0, mode=self.mode, ambiance=self.ambiance)
        )
        tick.mode = self.mode
        tick.ambiance = self.ambiance
        for deco in self._tick_decorators:
            deco(tick)
        self.last_tick = tick
        await self.broadcast("state.tick", tick)
        await self.bus.publish("tick", {"ts": ts, "tick": tick})


async def _noop_send(_text: str) -> None:
    return None
