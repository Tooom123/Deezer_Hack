"""Routes REST des souvenirs : profil, soirées, Space (photos, cartes), réactions, stickers.

Pas de comptes : l'identité est le ``deezyId`` gardé par le téléphone. Les écritures exigent
un profil existant et, pour une soirée, d'y avoir participé.
"""

from __future__ import annotations

import json
import re
import secrets
import unicodedata
from collections import Counter
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import FileResponse
from pydantic import Field

from . import db
from . import memories_db as mdb
from . import protocol as P
from .party import Party
from .services import deezy as deezy_service
from .services.catalog import catalog
from .services.clock import now_ms
from .services.replay import load_replay
from .services.session import registry
from .settings import DATA_DIR

MEDIA_DIR = DATA_DIR / "media"
PHOTOS_DIR = MEDIA_DIR / "photos"

MAX_PHOTO_BYTES = 6 * 1024 * 1024
MAX_PHOTOS_PER_AUTHOR = 30
DEFAULT_STICKERS = ["🔥", "💜", "🪩"]
DEFAULT_PRIMARY = "#A238FF"

PHOTO_NAME = re.compile(r"^[a-f0-9]{20}\.(jpg|png|webp)$")
COLOR = re.compile(r"^#[0-9A-Fa-f]{6}$")
STICKER_DEEZY = re.compile(r"^dz:(bulle|haricot|goutte):#[0-9A-Fa-f]{6}$")
STICKER_COVER = re.compile(r"^cv:\d{1,12}$")
NOT_EMOJI = re.compile(r"[A-Za-z0-9<>\"'&\s]")
MEDIA_TYPES = {"jpg": "image/jpeg", "png": "image/png", "webp": "image/webp"}

router = APIRouter(prefix="/api")


# ------------------------------------------------------------------ helpers
def clean_sticker(value: str) -> str | None:
    """Un sticker est un emoji, un Deezy (``dz:forme:#couleur``) ou une pochette (``cv:id``)."""
    v = value.strip()
    if not v or len(v) > 32:
        return None
    if v.startswith("dz:"):
        return v if STICKER_DEEZY.match(v) else None
    if v.startswith("cv:"):
        return v if STICKER_COVER.match(v) else None
    if len(v) > 16 or NOT_EMOJI.search(v):
        return None
    return v


def sniff_image(data: bytes) -> str | None:
    if data[:3] == b"\xff\xd8\xff":
        return "jpg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return None


def handle_for(name: str, deezy_id: str) -> str:
    base = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    base = re.sub(r"[^a-z0-9]+", "", base)[:14] or "deezy"
    return f"{base}_{deezy_id[-3:]}"


def _require_profile(deezy_id: str) -> db.DeezyProfile:
    mdb.ensure_tables()
    prof = db.get_profile(deezy_id)
    if prof is None:
        raise HTTPException(404, "Profil Deezy introuvable")
    return prof


def _live_party(night_id: str) -> Party | None:
    for party in registry.all():
        mem = party.services.get("memories")
        if mem is not None and mem.night_id == night_id:
            return party
    return None


def _summary(night_id: str) -> tuple[dict[str, Any] | None, Party | None]:
    """Bilan d'une soirée : calculé à la volée si elle est en cours, sinon lu sur disque."""
    party = _live_party(night_id)
    if party is not None:
        replay = party.services.get("replay")
        if replay is not None:
            data: dict[str, Any] = replay.summarize(night_id)
            return data, party
    return load_replay(night_id), party


def _require_member(night_id: str, deezy_id: str) -> Party | None:
    party = _live_party(night_id)
    if party is None and mdb.get_night(night_id) is None:
        raise HTTPException(404, "Soirée introuvable")
    if mdb.is_attendee(night_id, deezy_id):
        return party
    if party is not None and any(g.public.deezy_id == deezy_id for g in party.guests.values()):
        return party
    raise HTTPException(403, "Tu n'as pas participé à cette soirée")


def _person(
    deezy_id: str | None, name: str, dna: dict[str, Any] | None, guest_id: str | None = None
) -> dict[str, Any]:
    d = dna or {}
    return {
        "guestId": guest_id,
        "deezyId": deezy_id,
        "name": name,
        "primary": d.get("primary") or DEFAULT_PRIMARY,
        "shape": d.get("shape") or "bulle",
        "character": d.get("character"),
        "dna": d or None,
    }


def _night_guests(
    summary: dict[str, Any] | None, rows: list[mdb.NightAttendance]
) -> list[dict[str, Any]]:
    """Invités du bilan, complétés par les présences enregistrées (profils persistants)."""
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    for g in (summary or {}).get("guests", []):
        if g.get("kind") == "radio":
            continue
        did = g.get("deezyId")
        if did:
            seen.add(str(did))
        person = _person(did, str(g.get("name", "Invité")), g.get("dna"), g.get("id"))
        if not g.get("dna"):
            person["primary"] = g.get("primary") or DEFAULT_PRIMARY
            person["shape"] = g.get("shape") or "bulle"
            person["character"] = g.get("character")
        person["sync"] = g.get("sync")
        person["energy"] = g.get("energy")
        out.append(person)
    for row in rows:
        if row.deezy_id in seen:
            continue
        seen.add(row.deezy_id)
        prof = db.get_profile(row.deezy_id)
        out.append(_person(row.deezy_id, row.name, prof.dna if prof else None, row.guest_id))
    return out


def _track_out(t: dict[str, Any]) -> dict[str, Any]:
    tid = t.get("id") or t.get("trackId")
    return {
        "id": tid,
        "title": t.get("title", ""),
        "artist": t.get("artist", ""),
        "cover": t.get("cover"),
        "coverProxy": t.get("coverProxy") or (f"/api/cover/{tid}" if tid else None),
        "avgUnisson": t.get("avgUnisson"),
        "startedAt": t.get("startedAt"),
        "deezerUrl": t.get("deezerUrl") or (f"https://www.deezer.com/track/{tid}" if tid else None),
    }


def _now_playing(summary: dict[str, Any] | None, party: Party | None) -> dict[str, Any] | None:
    if party is not None:
        playing = getattr(party.services.get("timeline"), "current", None)
        track: P.TrackInfo | None = getattr(playing, "track", None)
        if track is not None:
            return {
                "title": track.title,
                "artist": track.artist,
                "cover": track.cover,
                "coverProxy": f"/api/cover/{track.id}",
                "live": True,
            }
    playlist = (summary or {}).get("playlist") or []
    if playlist:
        last = _track_out(playlist[-1])
        return {
            "title": last["title"],
            "artist": last["artist"],
            "cover": last["cover"],
            "coverProxy": last["coverProxy"],
            "live": False,
        }
    return None


def _night_brief(
    night_id: str,
    night: mdb.Night | None,
    summary: dict[str, Any] | None,
    party: Party | None,
    guests: list[dict[str, Any]],
    photo_count: int,
) -> dict[str, Any]:
    s = summary or {}
    code = (night.code if night else None) or s.get("code") or night_id.split("-")[0]
    started = (night.started_at if night else None) or s.get("startedAt") or s.get("createdAt") or 0
    live = party is not None
    ended = None if live else ((night.ended_at if night else None) or s.get("createdAt") or started)
    covers: list[str] = []
    for item in [*(s.get("topMoments") or []), *reversed(s.get("playlist") or [])]:
        url = _track_out(item)["coverProxy"]
        if url and url not in covers:
            covers.append(url)
        if len(covers) >= 4:
            break
    return {
        "id": night_id,
        "code": code,
        "title": (party.title if party else None) or s.get("title") or f"Soirée {code}",
        "hostName": s.get("hostName") or (party.host_name if party else None),
        "live": live,
        "startedAt": started,
        "endedAt": ended,
        "lastAt": now_ms() if live else ended,
        "guestCount": len(guests),
        "guests": guests[:8],
        "cover": covers[0] if covers else None,
        "covers": covers,
        "trackCount": len(s.get("playlist") or []),
        "photoCount": photo_count,
        "peakUnisson": s.get("peakUnisson"),
    }


def _reactions_out(rows: list[mdb.CardReaction], viewer: str | None) -> list[dict[str, Any]]:
    counts = Counter(r.emoji for r in rows)
    mine = {r.emoji for r in rows if viewer and r.deezy_id == viewer}
    return [{"emoji": e, "count": c, "mine": e in mine} for e, c in counts.most_common()]


def _cards_out(
    cards: list[mdb.SpaceCard], viewer: str | None, titles: dict[str, str] | None = None
) -> list[dict[str, Any]]:
    reactions = mdb.reactions_of([c.id for c in cards])
    profiles: dict[str, db.DeezyProfile | None] = {}
    out: list[dict[str, Any]] = []
    for card in cards:
        if card.author_id not in profiles:
            profiles[card.author_id] = db.get_profile(card.author_id)
        prof = profiles[card.author_id]
        payload = card.payload
        track = payload.get("track")
        out.append(
            {
                "id": card.id,
                "nightId": card.night_id,
                "nightTitle": (titles or {}).get(card.night_id or ""),
                "kind": card.kind,
                "authorId": card.author_id,
                "authorName": prof.name if prof else card.author_name,
                "authorDna": prof.dna if prof else None,
                "createdAt": card.created_at,
                "color": card.color,
                "photoUrl": (
                    f"/api/media/photos/{payload['file']}" if payload.get("file") else None
                ),
                "caption": payload.get("caption"),
                "text": payload.get("text"),
                "track": _track_out(track) if isinstance(track, dict) else None,
                "unisson": payload.get("unisson"),
                "djLine": payload.get("djLine"),
                "prompted": bool(payload.get("promptId")),
                "late": bool(payload.get("late")),
                "stickers": list(payload.get("stickers") or []),
                "reactions": _reactions_out(reactions.get(card.id, []), viewer),
            }
        )
    return out


def _top_stickers(counts: Counter[str], chosen: list[str] | None = None) -> list[str]:
    out = [s for s in (chosen or []) if s][:3]
    for emoji, _n in counts.most_common():
        if len(out) >= 3:
            break
        if emoji not in out:
            out.append(emoji)
    for emoji in DEFAULT_STICKERS:
        if len(out) >= 3:
            break
        if emoji not in out:
            out.append(emoji)
    return out[:3]


def _night_out(night_id: str, viewer: str | None) -> dict[str, Any]:
    night = mdb.get_night(night_id)
    summary, party = _summary(night_id)
    if night is None and summary is None:
        raise HTTPException(404, "Soirée introuvable")
    rows = mdb.attendees([night_id])
    guests = _night_guests(summary, rows)
    cards = mdb.cards_of_nights([night_id])
    cards_out = _cards_out(cards, viewer)
    brief = _night_brief(
        night_id, night, summary, party, guests, sum(1 for c in cards if c.kind == "photo")
    )
    counts: Counter[str] = Counter()
    if party is not None:
        counts.update(party.services["memories"].reactions)
    elif night is not None:
        counts.update(night.reactions)
    for card in cards_out:
        for r in card["reactions"]:
            counts[r["emoji"]] += int(r["count"])
    plain = Counter({e: n for e, n in counts.items() if not e.startswith(("dz:", "cv:"))})
    member = bool(viewer) and (
        any(r.deezy_id == viewer for r in rows) or any(g["deezyId"] == viewer for g in guests)
    )
    s = summary or {}
    return {
        **brief,
        "guests": guests,
        "member": member,
        "joinCode": brief["code"] if party is not None else None,
        "nowPlaying": _now_playing(summary, party),
        "tracks": [_track_out(t) for t in reversed(s.get("playlist") or [])],
        "topMoments": s.get("topMoments") or [],
        "djRecap": s.get("djRecap"),
        "stickers": _top_stickers(plain),
        "reactions": [{"emoji": e, "count": n} for e, n in plain.most_common(8)],
        "cards": cards_out,
        "replay": summary,
    }


# ---------------------------------------------------------------- lectures
@router.get("/deezy/{deezy_id}/feed")
async def profile_feed(deezy_id: str, viewer: str | None = None) -> dict[str, Any]:
    """Tout ce qu'affichent le profil, le fil, les amis et la liste des soirées."""
    prof = _require_profile(deezy_id)
    rows = mdb.attendance_of(deezy_id)
    night_ids = [r.night_id for r in rows]
    by_night: dict[str, list[mdb.NightAttendance]] = {}
    for r in mdb.attendees(night_ids):
        by_night.setdefault(r.night_id, []).append(r)
    night_cards = mdb.cards_of_nights(night_ids)
    photo_counts = Counter(c.night_id for c in night_cards if c.kind == "photo")

    nights: list[dict[str, Any]] = []
    playing: dict[str, dict[str, Any] | None] = {}
    plays: Counter[int] = Counter()
    track_info: dict[int, dict[str, Any]] = {}
    for row in rows:
        night = mdb.get_night(row.night_id)
        summary, party = _summary(row.night_id)
        guests = _night_guests(summary, by_night.get(row.night_id, []))
        nights.append(
            _night_brief(row.night_id, night, summary, party, guests, photo_counts[row.night_id])
        )
        playing[row.night_id] = _now_playing(summary, party)
        for t in (summary or {}).get("playlist") or []:
            info = _track_out(t)
            if isinstance(info["id"], int):
                plays[info["id"]] += 1
                track_info[info["id"]] = info
    nights.sort(key=lambda n: n["lastAt"] or 0, reverse=True)

    now_playing: dict[str, Any] | None = None
    if nights:
        np = playing.get(nights[0]["id"])
        if np is not None:
            now_playing = {**np, "nightId": nights[0]["id"], "nightTitle": nights[0]["title"]}

    favorites = [
        {**track_info[tid], "plays": n}
        for tid, n in sorted(
            plays.items(),
            key=lambda kv: (kv[1], track_info[kv[0]].get("avgUnisson") or 0),
            reverse=True,
        )[:6]
    ]

    friends: dict[str, dict[str, Any]] = {}
    for night_rows in by_night.values():
        for r in night_rows:
            if r.deezy_id == deezy_id:
                continue
            f = friends.setdefault(r.deezy_id, {"nights": 0, "lastAt": 0, "name": r.name})
            f["nights"] += 1
            f["lastAt"] = max(int(f["lastAt"]), r.joined_at)
    friends_out: list[dict[str, Any]] = []
    for fid, f in friends.items():
        fprof = db.get_profile(fid)
        name = fprof.name if fprof else str(f["name"])
        friends_out.append(
            {
                **_person(fid, name, fprof.dna if fprof else None),
                "handle": handle_for(name, fid),
                "nights": f["nights"],
                "lastAt": f["lastAt"],
            }
        )
    friends_out.sort(key=lambda x: (x["nights"], x["lastAt"]), reverse=True)

    titles = {n["id"]: n["title"] for n in nights}
    mine = mdb.cards_by_author(deezy_id)
    merged = {c.id: c for c in [*night_cards, *mine]}
    updates = sorted(merged.values(), key=lambda c: c.created_at, reverse=True)[:60]
    who = viewer or deezy_id
    return {
        "profile": {
            "id": prof.id,
            "name": prof.name,
            "handle": handle_for(prof.name, prof.id),
            "dna": prof.dna,
            "xp": prof.xp,
            "level": deezy_service.level_for(prof.xp),
            "accessories": prof.accessories,
            "parties": len(rows),
            "stickers": _top_stickers(mdb.emojis_used_by(deezy_id), mdb.get_stickers(deezy_id)),
        },
        "nowPlaying": now_playing,
        "nights": nights,
        "favorites": favorites,
        "cards": _cards_out(mine, who, titles),
        "updates": _cards_out(updates, who, titles),
        "friends": friends_out,
    }


@router.get("/nights/{night_id}")
async def night_detail(night_id: str, viewer: str | None = None) -> dict[str, Any]:
    mdb.ensure_tables()
    return _night_out(night_id, viewer)


@router.get("/media/photos/{name}")
async def photo_file(name: str) -> FileResponse:
    if not PHOTO_NAME.match(name):
        raise HTTPException(404, "Photo introuvable")
    path = PHOTOS_DIR / name
    if not path.exists():
        raise HTTPException(404, "Photo introuvable")
    return FileResponse(
        path,
        media_type=MEDIA_TYPES[name.rsplit(".", 1)[1]],
        headers={"Cache-Control": "public, max-age=31536000, immutable"},
    )


# ------------------------------------------------------------------- photos
async def _read_photo(request: Request) -> tuple[bytes, str]:
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > MAX_PHOTO_BYTES:
        raise HTTPException(413, "Photo trop lourde (6 Mo maximum)")
    data = await request.body()
    if len(data) > MAX_PHOTO_BYTES:
        raise HTTPException(413, "Photo trop lourde (6 Mo maximum)")
    ext = sniff_image(data)
    if ext is None:
        raise HTTPException(415, "Format non pris en charge : JPEG, PNG ou WebP")
    return data, ext


def _save_photo_card(
    data: bytes,
    ext: str,
    author: db.DeezyProfile,
    night_id: str | None,
    caption: str,
    context: dict[str, Any] | None,
    prompt_id: str | None = None,
    late: bool = False,
) -> mdb.SpaceCard:
    if mdb.count_photos(night_id, author.id) >= MAX_PHOTOS_PER_AUTHOR:
        raise HTTPException(429, "Tu as atteint la limite de photos pour ce Space")
    PHOTOS_DIR.mkdir(parents=True, exist_ok=True)
    name = f"{secrets.token_hex(10)}.{ext}"
    (PHOTOS_DIR / name).write_bytes(data)
    payload: dict[str, Any] = {"file": name}
    if caption.strip():
        payload["caption"] = caption.strip()[:120]
    if context:
        for key in ("track", "unisson", "djLine"):
            if context.get(key) is not None:
                payload[key] = context[key]
    if prompt_id:
        payload["promptId"] = prompt_id
        payload["late"] = late
    return mdb.save_card(
        mdb.SpaceCard(
            id="c" + secrets.token_hex(6),
            night_id=night_id,
            author_id=author.id,
            author_name=author.name,
            kind="photo",
            payload_json=json.dumps(payload, ensure_ascii=False),
            created_at=now_ms(),
        )
    )


async def _announce(party: Party | None, card: mdb.SpaceCard) -> None:
    if party is None:
        return
    payload = card.payload
    track = payload.get("track") or {}
    await party.services["memories"].announce_photo(
        card.id,
        card.author_id,
        card.author_name,
        f"/api/media/photos/{payload['file']}",
        bool(payload.get("late")),
        track.get("title"),
    )


@router.post("/parties/{code}/photos")
async def add_party_photo(
    code: str,
    request: Request,
    guest_id: str = Query(alias="guestId"),
    caption: str = Query("", max_length=120),
    prompt_id: str | None = Query(None, alias="promptId", max_length=24),
) -> dict[str, Any]:
    """Photo prise depuis la Télécommande pendant la soirée (moment photo ou photo libre)."""
    party = registry.get(code)
    if party is None:
        raise HTTPException(404, "Soirée introuvable")
    guest = party.guests.get(guest_id)
    mem = party.services.get("memories")
    if guest is None or not guest.public.deezy_id or mem is None:
        raise HTTPException(403, "Invité inconnu de cette soirée")
    author = _require_profile(guest.public.deezy_id)
    data, ext = await _read_photo(request)
    mem.record_guest(guest.public)
    late = False
    if prompt_id:
        current = mem.prompt
        late = current is None or current.id != prompt_id or now_ms() > current.deadline_ts
    card = _save_photo_card(
        data, ext, author, mem.night_id, caption, mem.context(), prompt_id, late
    )
    await _announce(party, card)
    return _cards_out([card], author.id)[0]


@router.post("/nights/{night_id}/photos")
async def add_night_photo(
    night_id: str,
    request: Request,
    deezy_id: str = Query(alias="deezyId"),
    caption: str = Query("", max_length=120),
) -> dict[str, Any]:
    """Photo ajoutée au Space d'une soirée depuis sa page (pendant ou après)."""
    author = _require_profile(deezy_id)
    party = _require_member(night_id, deezy_id)
    data, ext = await _read_photo(request)
    context = party.services["memories"].context() if party is not None else None
    card = _save_photo_card(data, ext, author, night_id, caption, context)
    await _announce(party, card)
    return _cards_out([card], author.id)[0]


@router.post("/deezy/{deezy_id}/photos")
async def add_profile_photo(
    deezy_id: str, request: Request, caption: str = Query("", max_length=120)
) -> dict[str, Any]:
    """Photo ajoutée au Space du profil, hors soirée."""
    author = _require_profile(deezy_id)
    data, ext = await _read_photo(request)
    card = _save_photo_card(data, ext, author, None, caption, None)
    return _cards_out([card], author.id)[0]


# ------------------------------------------------------------------- cartes
class CardIn(P.Msg):
    deezy_id: str
    kind: Literal["track", "quote"]
    track_id: int | None = None
    text: str | None = Field(default=None, max_length=140)
    color: str | None = None
    night_id: str | None = None


class CardPatch(P.Msg):
    deezy_id: str
    color: str | None = None
    caption: str | None = Field(default=None, max_length=140)
    stickers: list[str] | None = None


class ReactionIn(P.Msg):
    deezy_id: str
    emoji: str


class StickersIn(P.Msg):
    stickers: list[str]


async def _track_snapshot(track_id: int, night_id: str | None) -> dict[str, Any]:
    if night_id:
        summary, _party = _summary(night_id)
        for t in (summary or {}).get("playlist") or []:
            if t.get("id") == track_id:
                return {k: t.get(k) for k in ("id", "title", "artist", "cover")}
    found = await catalog().track(track_id)
    if found is None:
        raise HTTPException(404, "Titre introuvable")
    return {
        "id": found.id,
        "title": found.title,
        "artist": found.artist_name,
        "cover": found.cover,
    }


@router.post("/cards")
async def add_card(body: CardIn) -> dict[str, Any]:
    """Ajoute une carte Titre ou Mot au Space d'une soirée (ou du profil si ``nightId`` est vide)."""
    author = _require_profile(body.deezy_id)
    if body.night_id:
        _require_member(body.night_id, body.deezy_id)
    if body.color and not COLOR.match(body.color):
        raise HTTPException(422, "Couleur invalide")
    payload: dict[str, Any]
    if body.kind == "track":
        if body.track_id is None:
            raise HTTPException(422, "Titre manquant")
        payload = {"track": await _track_snapshot(body.track_id, body.night_id)}
    else:
        text = (body.text or "").strip()
        if not text:
            raise HTTPException(422, "Écris quelques mots")
        payload = {"text": text}
    card = mdb.save_card(
        mdb.SpaceCard(
            id="c" + secrets.token_hex(6),
            night_id=body.night_id or None,
            author_id=author.id,
            author_name=author.name,
            kind=body.kind,
            payload_json=json.dumps(payload, ensure_ascii=False),
            color=body.color,
            created_at=now_ms(),
        )
    )
    return _cards_out([card], author.id)[0]


def _own_card(card_id: str, deezy_id: str) -> mdb.SpaceCard:
    card = mdb.get_card(card_id)
    if card is None:
        raise HTTPException(404, "Carte introuvable")
    if card.author_id != deezy_id:
        raise HTTPException(403, "Seul l'auteur peut modifier cette carte")
    return card


@router.patch("/cards/{card_id}")
async def update_card(card_id: str, body: CardPatch) -> dict[str, Any]:
    card = _own_card(card_id, body.deezy_id)
    payload = card.payload
    if body.color is not None:
        if not COLOR.match(body.color):
            raise HTTPException(422, "Couleur invalide")
        card.color = body.color
    if body.caption is not None:
        key = "text" if card.kind == "quote" else "caption"
        text = body.caption.strip()
        if text:
            payload[key] = text
        elif key == "caption":
            payload.pop("caption", None)
    if body.stickers is not None:
        payload["stickers"] = [s for s in map(clean_sticker, body.stickers) if s][:3]
    card.payload_json = json.dumps(payload, ensure_ascii=False)
    return _cards_out([mdb.save_card(card)], body.deezy_id)[0]


@router.delete("/cards/{card_id}")
async def remove_card(card_id: str, deezy_id: str = Query(alias="deezyId")) -> dict[str, Any]:
    card = _own_card(card_id, deezy_id)
    name = str(card.payload.get("file") or "")
    mdb.delete_card(card_id)
    if PHOTO_NAME.match(name):
        (PHOTOS_DIR / name).unlink(missing_ok=True)
    return {"ok": True}


@router.post("/cards/{card_id}/reactions")
async def react_to_card(card_id: str, body: ReactionIn) -> dict[str, Any]:
    """Pose ou retire une réaction ; en soirée, l'emoji s'affiche aussi sur la Scène."""
    card = mdb.get_card(card_id)
    if card is None:
        raise HTTPException(404, "Carte introuvable")
    _require_profile(body.deezy_id)
    emoji = clean_sticker(body.emoji)
    if emoji is None:
        raise HTTPException(422, "Réaction invalide")
    on = mdb.toggle_reaction(card_id, body.deezy_id, emoji, now_ms())
    if on and card.night_id and not emoji.startswith(("dz:", "cv:")):
        party = _live_party(card.night_id)
        guest = (
            next((g for g in party.guests.values() if g.public.deezy_id == body.deezy_id), None)
            if party is not None
            else None
        )
        if party is not None and guest is not None:
            party.services["memories"].reactions[emoji] += 1
            await party.broadcast(
                "reaction", P.Reaction(guest_id=guest.id, name=guest.name, emoji=emoji)
            )
    rows = mdb.reactions_of([card_id]).get(card_id, [])
    return {"on": on, "reactions": _reactions_out(rows, body.deezy_id)}


@router.put("/deezy/{deezy_id}/stickers")
async def set_profile_stickers(deezy_id: str, body: StickersIn) -> dict[str, Any]:
    _require_profile(deezy_id)
    stickers = [s for s in map(clean_sticker, body.stickers) if s][:3]
    mdb.set_stickers(deezy_id, stickers)
    return {"stickers": _top_stickers(mdb.emojis_used_by(deezy_id), stickers)}
