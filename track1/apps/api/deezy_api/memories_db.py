"""Persistance des souvenirs : soirées, présences, cartes du Space, réactions, stickers.

Tables séparées de ``db.py`` : aucune table existante n'est modifiée, donc pas de migration.
On ne stocke ici que ce que les invités choisissent de garder (photos, mots, réactions) et
leur présence à une soirée ; le mouvement reste calculé en direct.
"""

from __future__ import annotations

import json
from collections import Counter
from typing import Any

from sqlmodel import Field, SQLModel, col, select

from . import db

_ready = False


class Night(SQLModel, table=True):
    """Une soirée archivée (ou en cours tant que ``ended_at`` est vide)."""

    id: str = Field(primary_key=True)
    code: str = Field(index=True)
    started_at: int = 0
    ended_at: int | None = None
    host_name: str | None = None
    reactions_json: str = "{}"

    @property
    def reactions(self) -> dict[str, int]:
        try:
            raw = json.loads(self.reactions_json or "{}")
        except json.JSONDecodeError:
            return {}
        return {str(k): int(v) for k, v in dict(raw).items()}


class NightAttendance(SQLModel, table=True):
    """Présence d'un profil Deezy à une soirée."""

    id: str = Field(primary_key=True)  # f"{night_id}:{deezy_id}"
    night_id: str = Field(index=True)
    deezy_id: str = Field(index=True)
    guest_id: str = ""
    name: str = ""
    joined_at: int = 0


class SpaceCard(SQLModel, table=True):
    """Une carte du Space : photo, titre épinglé ou mot."""

    id: str = Field(primary_key=True)
    night_id: str | None = Field(default=None, index=True)
    author_id: str = Field(index=True)
    author_name: str = ""
    kind: str = "photo"  # photo | track | quote
    payload_json: str = "{}"
    color: str | None = None
    created_at: int = 0

    @property
    def payload(self) -> dict[str, Any]:
        try:
            return dict(json.loads(self.payload_json or "{}"))
        except json.JSONDecodeError:
            return {}


class CardReaction(SQLModel, table=True):
    id: str = Field(primary_key=True)  # f"{card_id}:{deezy_id}:{emoji}"
    card_id: str = Field(index=True)
    deezy_id: str = Field(index=True)
    emoji: str = ""
    created_at: int = 0


class ProfileExtra(SQLModel, table=True):
    """Compléments du profil (les trois stickers autour de l'avatar)."""

    deezy_id: str = Field(primary_key=True)
    stickers_json: str = "[]"


def ensure_tables() -> None:
    """Crée les tables manquantes (idempotent, une fois par processus)."""
    global _ready
    if not _ready:
        SQLModel.metadata.create_all(db.engine())
        _ready = True


# ------------------------------------------------------------------ soirées
def get_night(night_id: str) -> Night | None:
    ensure_tables()
    with db.session() as s:
        return s.get(Night, night_id)


def save_night(night: Night) -> None:
    ensure_tables()
    with db.session() as s:
        s.merge(night)
        s.commit()


def close_night(night_id: str, ended_at: int | None, reactions: dict[str, int]) -> None:
    ensure_tables()
    with db.session() as s:
        night = s.get(Night, night_id)
        if night is None:
            return
        if ended_at is not None:
            night.ended_at = ended_at
        night.reactions_json = json.dumps(reactions, ensure_ascii=False)
        s.add(night)
        s.commit()


def add_attendance(night_id: str, deezy_id: str, guest_id: str, name: str, ts: int) -> bool:
    """Inscrit un profil à une soirée. Renvoie ``True`` si c'est une nouvelle présence."""
    ensure_tables()
    key = f"{night_id}:{deezy_id}"
    with db.session() as s:
        row = s.get(NightAttendance, key)
        created = row is None
        if row is None:
            row = NightAttendance(
                id=key, night_id=night_id, deezy_id=deezy_id, guest_id=guest_id, joined_at=ts
            )
        row.name = name
        row.guest_id = guest_id or row.guest_id
        s.add(row)
        s.commit()
        return created


def attendance_of(deezy_id: str, limit: int = 40) -> list[NightAttendance]:
    ensure_tables()
    with db.session() as s:
        stmt = (
            select(NightAttendance)
            .where(NightAttendance.deezy_id == deezy_id)
            .order_by(col(NightAttendance.joined_at).desc())
            .limit(limit)
        )
        return list(s.exec(stmt))


def attendees(night_ids: list[str]) -> list[NightAttendance]:
    if not night_ids:
        return []
    ensure_tables()
    with db.session() as s:
        stmt = (
            select(NightAttendance)
            .where(col(NightAttendance.night_id).in_(night_ids))
            .order_by(col(NightAttendance.joined_at))
        )
        return list(s.exec(stmt))


def is_attendee(night_id: str, deezy_id: str) -> bool:
    ensure_tables()
    with db.session() as s:
        return s.get(NightAttendance, f"{night_id}:{deezy_id}") is not None


# -------------------------------------------------------------------- cartes
def get_card(card_id: str) -> SpaceCard | None:
    ensure_tables()
    with db.session() as s:
        return s.get(SpaceCard, card_id)


def save_card(card: SpaceCard) -> SpaceCard:
    ensure_tables()
    with db.session() as s:
        merged = s.merge(card)
        s.commit()
        s.refresh(merged)
        return merged


def delete_card(card_id: str) -> None:
    ensure_tables()
    with db.session() as s:
        for r in s.exec(select(CardReaction).where(CardReaction.card_id == card_id)):
            s.delete(r)
        card = s.get(SpaceCard, card_id)
        if card is not None:
            s.delete(card)
        s.commit()


def cards_of_nights(night_ids: list[str], limit: int = 200) -> list[SpaceCard]:
    if not night_ids:
        return []
    ensure_tables()
    with db.session() as s:
        stmt = (
            select(SpaceCard)
            .where(col(SpaceCard.night_id).in_(night_ids))
            .order_by(col(SpaceCard.created_at).desc())
            .limit(limit)
        )
        return list(s.exec(stmt))


def cards_by_author(deezy_id: str, limit: int = 200) -> list[SpaceCard]:
    ensure_tables()
    with db.session() as s:
        stmt = (
            select(SpaceCard)
            .where(SpaceCard.author_id == deezy_id)
            .order_by(col(SpaceCard.created_at).desc())
            .limit(limit)
        )
        return list(s.exec(stmt))


def count_photos(night_id: str | None, author_id: str) -> int:
    ensure_tables()
    with db.session() as s:
        stmt = select(SpaceCard).where(SpaceCard.author_id == author_id, SpaceCard.kind == "photo")
        return sum(1 for c in s.exec(stmt) if c.night_id == night_id)


# ----------------------------------------------------------------- réactions
def reactions_of(card_ids: list[str]) -> dict[str, list[CardReaction]]:
    out: dict[str, list[CardReaction]] = {cid: [] for cid in card_ids}
    if not card_ids:
        return out
    ensure_tables()
    with db.session() as s:
        stmt = (
            select(CardReaction)
            .where(col(CardReaction.card_id).in_(card_ids))
            .order_by(col(CardReaction.created_at))
        )
        for r in s.exec(stmt):
            out.setdefault(r.card_id, []).append(r)
    return out


def toggle_reaction(card_id: str, deezy_id: str, emoji: str, ts: int) -> bool:
    """Ajoute la réaction, ou la retire si elle existait. Renvoie ``True`` si elle est posée."""
    ensure_tables()
    key = f"{card_id}:{deezy_id}:{emoji}"
    with db.session() as s:
        row = s.get(CardReaction, key)
        if row is not None:
            s.delete(row)
            s.commit()
            return False
        s.add(CardReaction(id=key, card_id=card_id, deezy_id=deezy_id, emoji=emoji, created_at=ts))
        s.commit()
        return True


def emojis_used_by(deezy_id: str) -> Counter[str]:
    ensure_tables()
    with db.session() as s:
        rows = s.exec(select(CardReaction).where(CardReaction.deezy_id == deezy_id))
        return Counter(r.emoji for r in rows)


# ------------------------------------------------------------------ stickers
def get_stickers(deezy_id: str) -> list[str]:
    ensure_tables()
    with db.session() as s:
        row = s.get(ProfileExtra, deezy_id)
    if row is None:
        return []
    try:
        return [str(x) for x in json.loads(row.stickers_json or "[]")]
    except json.JSONDecodeError:
        return []


def set_stickers(deezy_id: str, stickers: list[str]) -> None:
    ensure_tables()
    with db.session() as s:
        s.merge(
            ProfileExtra(deezy_id=deezy_id, stickers_json=json.dumps(stickers, ensure_ascii=False))
        )
        s.commit()
