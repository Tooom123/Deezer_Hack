"""Persistance SQLite (SQLModel) : profils Deezy, replays, soirées.

Aucune donnée de santé n'est stockée : le pouls reste en mémoire pendant la soirée,
seuls les indices agrégés partent dans le replay.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from sqlalchemy import Engine
from sqlmodel import Field, Session, SQLModel, create_engine, select

from .settings import get_settings

_engine: Engine | None = None


class DeezyProfile(SQLModel, table=True):
    id: str = Field(primary_key=True)
    name: str
    dna_json: str = "{}"
    xp: int = 0
    level: int = 1
    accessories_json: str = "[]"
    parties: int = 0
    created_at: int = 0
    updated_at: int = 0

    @property
    def dna(self) -> dict[str, Any]:
        return dict(json.loads(self.dna_json or "{}"))

    @property
    def accessories(self) -> list[str]:
        return list(json.loads(self.accessories_json or "[]"))


class ReplayRecord(SQLModel, table=True):
    id: str = Field(primary_key=True)
    party_code: str = Field(index=True)
    created_at: int = 0
    payload_json: str = "{}"


def engine() -> Engine:
    global _engine
    if _engine is None:
        path = Path(get_settings().db_path)
        path.parent.mkdir(parents=True, exist_ok=True)
        _engine = create_engine(f"sqlite:///{path}", connect_args={"check_same_thread": False})
    return _engine


def init_db() -> None:
    SQLModel.metadata.create_all(engine())


def session() -> Session:
    return Session(engine())


def get_profile(profile_id: str) -> DeezyProfile | None:
    with session() as s:
        return s.get(DeezyProfile, profile_id)


def save_profile(profile: DeezyProfile) -> DeezyProfile:
    with session() as s:
        merged = s.merge(profile)
        s.commit()
        s.refresh(merged)
        return merged


def save_replay(rec: ReplayRecord) -> None:
    with session() as s:
        s.merge(rec)
        s.commit()


def get_replay(replay_id: str) -> ReplayRecord | None:
    with session() as s:
        return s.get(ReplayRecord, replay_id)


def list_replays(limit: int = 20) -> list[ReplayRecord]:
    with session() as s:
        stmt = select(ReplayRecord).order_by(ReplayRecord.created_at.desc()).limit(limit)  # type: ignore[attr-defined]
        return list(s.exec(stmt))
