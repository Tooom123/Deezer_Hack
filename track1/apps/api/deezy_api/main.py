"""Point d'entrée FastAPI : REST + WebSocket temps réel."""

from __future__ import annotations

import contextlib
from collections.abc import AsyncIterator
from typing import Any

import structlog
from fastapi import FastAPI, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from . import protocol as P
from .logging_setup import setup_logging
from .services.clock import now_ms
from .services.session import registry
from .settings import get_settings

settings = get_settings()
setup_logging(settings.log_level)
log = structlog.get_logger("api")


@contextlib.asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    from . import db

    db.init_db()
    log.info("api.started", adapters=[a.model_dump() for a in _adapters()])
    yield
    await registry.close_all()


def _adapters() -> list[P.AdapterInfo]:
    from .adapters.registry import describe

    return describe(settings)


app = FastAPI(title="Deezy API", version="0.1.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


# --------------------------------------------------------------------- REST
class CreatePartyIn(BaseModel):
    host_name: str | None = None
    title: str | None = None


@app.get("/api/health")
async def health() -> dict[str, Any]:
    return {"ok": True, "ts": now_ms(), "parties": len(registry.all())}


@app.get("/api/config")
async def config() -> dict[str, Any]:
    return {
        "publicUrl": settings.reachable_url(),
        "demoMode": settings.demo_mode,
        "adapters": [a.model_dump(by_alias=True) for a in _adapters()],
        "serverTs": now_ms(),
    }


@app.post("/api/parties")
async def create_party(body: CreatePartyIn | None = None) -> dict[str, Any]:
    party = await registry.create(host_name=body.host_name if body else None)
    if body and body.title:
        party.title = " ".join(body.title.split())[:40] or None
    return {"code": party.code}


class PartyTitleIn(BaseModel):
    title: str = ""


@app.post("/api/parties/{code}/title")
async def set_party_title(code: str, body: PartyTitleIn) -> dict[str, Any]:
    """Nom de la soirée, choisi sur la Scène : tous les téléphones le voient en tête."""
    party = registry.get(code)
    if party is None:
        raise HTTPException(404, "Soirée introuvable")
    party.title = " ".join(body.title.split())[:40] or None
    await party.broadcast("state.snapshot", party.snapshot())
    return {"title": party.title}


@app.get("/api/parties/{code}")
async def get_party(code: str) -> dict[str, Any]:
    party = registry.get(code)
    if party is None:
        raise HTTPException(404, "Soirée introuvable")
    return {
        "code": party.code,
        "createdAt": party.created_at,
        "guests": len(party.active_guests()),
        "lang": party.lang,
        "mode": party.mode,
    }


# ---------------------------------------------------------------- WebSocket
@app.websocket("/ws/{code}")
async def ws_endpoint(
    websocket: WebSocket,
    code: str,
    role: P.Role = Query("guest"),
    guest_id: str | None = Query(None, alias="guestId"),
) -> None:
    await websocket.accept()
    party = registry.get(code)
    if party is None:
        # La Scène et la Console peuvent (re)créer la soirée après un redémarrage du back.
        if role in ("stage", "console"):
            party = await registry.get_or_create(code)
        else:
            await websocket.send_json(
                P.envelope(
                    "error", P.ErrorMsg(code="no_party", message="Soirée introuvable"), now_ms()
                )
            )
            await websocket.close(code=4404)
            return

    async def send_text(text: str) -> None:
        await websocket.send_text(text)

    client = await party.connect(role, send_text, guest_id)
    try:
        while True:
            raw = await websocket.receive_text()
            await party.handle_raw(client, raw)
    except WebSocketDisconnect:
        pass
    except Exception:
        log.exception("ws.error", code=code)
    finally:
        await party.disconnect(client)


def _include_routers() -> None:
    from .deezer_auth import router as deezer_router
    from .routes import router
    from .routes_memories import router as memories_router

    app.include_router(router)
    app.include_router(deezer_router)
    app.include_router(memories_router)


_include_routers()
