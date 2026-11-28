"""Goûts des invités : 3 artistes aimés + 1 détesté, étendus par les artistes similaires."""

from __future__ import annotations

import asyncio
import re
import time
from typing import TYPE_CHECKING, Any

import structlog

from .. import protocol as P
from ..adapters.llm import LLMAdapter, LLMError, RulesLLM
from ..deezer_auth import DeezerError, deezer_auth
from . import deezy as deezy_service
from .catalog import catalog

if TYPE_CHECKING:
    from ..party import Client, Guest, Party

log = structlog.get_logger("taste")

AFFINITY_LIKED = 1.0
AFFINITY_RELATED = 0.7
AFFINITY_GENRE = 0.4
AFFINITY_OTHER = 0.1


def affinity(g: Guest, artist_id: int, artist_genre: str | None) -> float | None:
    """Affinité d'un invité pour un artiste. ``None`` = exclu (artiste détesté)."""
    if g.hated_id is not None and artist_id == g.hated_id:
        return None
    if artist_id in g.liked_ids:
        return AFFINITY_LIKED
    if artist_id in g.related_ids:
        return AFFINITY_RELATED
    if artist_genre and artist_genre in g.genres:
        return AFFINITY_GENRE
    return AFFINITY_OTHER


FAVORITES_QUERY = "query Favorites { me { favorites { artists { edges { node { id name } } } } } }"
FAVORITES_TTL_S = 300.0
_favorites_cache: tuple[float, list[P.ArtistRef]] | None = None


async def account_favorite_artists(limit: int = 12) -> list[P.ArtistRef]:
    """Artistes favoris du compte Deezer connecté sur la Scène (GraphQL Pipe), en cache 5 min."""
    global _favorites_cache
    now = time.monotonic()
    if _favorites_cache and now - _favorites_cache[0] < FAVORITES_TTL_S:
        return _favorites_cache[1][:limit]
    try:
        data = await deezer_auth().party_query(FAVORITES_QUERY)
    except DeezerError as exc:
        log.warning("taste.favorites_failed", error=exc.code)
        return []
    edges = (((data or {}).get("me") or {}).get("favorites") or {}).get("artists") or {}
    refs: list[P.ArtistRef] = []
    for e in edges.get("edges") or []:
        node = (e or {}).get("node") or {}
        name = str(node.get("name") or "").strip()
        if not name:
            continue
        raw_id = node.get("id")
        try:
            aid: int | None = int(str(raw_id)) if raw_id is not None else None
        except ValueError:
            aid = None
        refs.append(P.ArtistRef(id=aid, name=name))
    if refs:
        _favorites_cache = (now, refs)
    return refs[:limit]


async def default_liked(party: Party) -> list[P.ArtistRef]:
    """Goûts par défaut d'un invité : favoris du compte Deezer, sinon suggestions du catalogue."""
    favorites = await account_favorite_artists()
    if favorites:
        return favorites
    suggestions = await catalog().suggestions(party.lang)
    return [P.ArtistRef(id=a.id or None, name=a.name, picture=a.picture) for a in suggestions[:5]]


async def apply_tastes(
    party: Party, g: Guest, liked: list[P.ArtistRef], hated: P.ArtistRef | None
) -> None:
    cat = catalog()
    if not liked:
        # Plus de choix d'artistes sur le téléphone : on part des goûts du compte Deezer
        liked = await default_liked(party)
        if hated and hated.name.strip():
            liked = [a for a in liked if a.name.lower() != hated.name.lower()]
    resolved = await asyncio.gather(*(cat.resolve_artist(r) for r in liked[:8]))
    artists = [a for a in resolved if a is not None]
    hated_a = await cat.resolve_artist(hated) if hated and hated.name.strip() else None
    g.liked_ids = [a.id for a in artists]
    g.hated_id = hated_a.id if hated_a else None
    g.public.liked = [P.ArtistRef(id=a.id, name=a.name, picture=a.picture) for a in artists] or [
        P.ArtistRef(name=r.name) for r in liked[:5]
    ]
    g.public.hated = (
        P.ArtistRef(id=hated_a.id, name=hated_a.name, picture=hated_a.picture)
        if hated_a
        else (hated if hated and hated.name.strip() else None)
    )
    g.genres = list(await asyncio.gather(*(cat.genre_of(a.id) for a in artists)))
    deezy_service.refresh_dna(g)
    deezy_service.ensure_character(party, g)
    g.public.onboarded = True
    deezy_service.persist(g)
    await party.update_guest(g)
    names = ", ".join(a.name for a in g.public.liked)
    party.log(
        "taste",
        f"{g.name} aime {names}" + (f", déteste {g.public.hated.name}" if g.public.hated else ""),
    )
    await party.bus.publish("taste.updated", {"guest_id": g.id})
    # Extension du pool (artistes similaires + tops) en tâche de fond.
    asyncio.get_running_loop().create_task(expand_pool(party, g))


async def expand_pool(party: Party, g: Guest) -> None:
    cat = catalog()
    related: set[int] = set()
    for aid in g.liked_ids:
        try:
            rel = await cat.related(aid, limit=8)
            related.update(a.id for a in rel)
            await cat.top_tracks(aid, limit=10)
            for a in rel[:4]:
                await cat.top_tracks(a.id, limit=6)
        except Exception:
            log.exception("taste.expand_failed", artist_id=aid)
    g.related_ids = related - set(g.liked_ids) - ({g.hated_id} if g.hated_id else set())
    await party.bus.publish("pool.updated", {"guest_id": g.id})


# ------------------------------------------------------------ onboarding vocal
TASTE_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "liked": {"type": "array", "items": {"type": "string"}},
        "hated": {"type": "string", "description": "artiste détesté, sinon vide"},
    },
    "required": ["liked", "hated"],
    "additionalProperties": False,
}

TASTE_PROMPT = """Un invité de soirée répond à la question « Dis-moi 3 artistes que tu adores et 1
que tu ne supportes pas ». Transcription automatique (fautes possibles) : « {text} »
Extrais les noms d'artistes ou de groupes musicaux, orthographiés correctement :
"liked" (au plus 5, dans l'ordre) et "hated" (un seul, vide s'il n'en cite pas).
N'invente aucun artiste qui n'est pas cité."""

_HATE = re.compile(
    r"(?:je\s+)?(?:d[ée]teste|ne\s+supporte\s+pas|supporte\s+pas|n'?aime\s+pas|odeio|"
    r"n[ãa]o\s+suporto|n[ãa]o\s+gosto\s+de)\s+(?:du|de\s+la|des|de|d'|le|la|les)?\s*",
    re.IGNORECASE,
)
_LEAD = re.compile(
    r"^(?:(?:alors|euh|bah|ben|bon|ok|oui|moi|perso|ent[ãa]o|eu)[\s,]+)*"
    r"(?:j'?\s*adore|j'?\s*aime(?:\s+bien)?|"
    r"je\s+kiffe|amo|adoro|gosto\s+de|curto)?\s*",
    re.IGNORECASE,
)


def parse_tastes_rules(text: str) -> tuple[list[str], str | None]:
    """Repli sans LLM : « j'adore A, B et C, je déteste D » → ([A, B, C], D)."""
    hated: str | None = None
    m = _HATE.search(text)
    liked_part = text
    if m:
        liked_part = text[: m.start()]
        rest = re.split(r"[,.;!?]|\s+(?:et|e|mais)\s+", text[m.end() :])[0].strip()
        hated = rest or None
    liked_part = _LEAD.sub("", liked_part.strip())
    liked_part = re.sub(r"(?:[\s,]+(?:mais|par contre|et|e))?[\s,]*$", "", liked_part)
    pieces = re.split(r"\s*(?:,|;|/|\bet\b|\be\b|\bpuis\b)\s*", liked_part)
    stop = {"", "mais", "par contre", "et", "e", "aussi"}
    liked = [p.strip(" .!?'\"").strip() for p in pieces]
    liked = [p for p in liked if p.lower() not in stop and len(p) >= 2][:5]
    return liked, hated


async def extract_tastes(llm: LLMAdapter, text: str) -> tuple[list[str], str | None]:
    """Artistes aimés / détesté depuis une phrase ; LLM si disponible, sinon règles."""
    if not isinstance(llm, RulesLLM):
        try:
            data = await llm.complete_json(TASTE_SCHEMA, TASTE_PROMPT.format(text=text[:400]))
            liked = [str(x).strip() for x in data.get("liked", []) if str(x).strip()][:5]
            hated = str(data.get("hated", "")).strip() or None
            if liked or hated:
                return liked, hated
        except LLMError as exc:
            log.warning("taste.llm_failed", error=str(exc))
    return parse_tastes_rules(text)


def attach(party: Party) -> None:
    async def on_taste(client: Client | None, _t: str, data: P.Msg) -> None:
        assert isinstance(data, P.TasteSubmit)
        g = party.guests.get(client.guest_id or "") if client else None
        if g is None:
            return
        await apply_tastes(party, g, data.liked, data.hated)

    async def on_voice_taste(evt: dict[str, Any]) -> None:
        g = party.guests.get(str(evt.get("guest_id") or ""))
        text = str(evt.get("text") or "").strip()
        if g is None or not text:
            return
        llm = party.services.get("llm") or RulesLLM()
        liked, hated = await extract_tastes(llm, text)
        if not liked:
            party.log("taste", f"Aucun artiste compris pour {g.name} : « {text} »", "warn")
            return
        await apply_tastes(
            party,
            g,
            [P.ArtistRef(name=n) for n in liked],
            P.ArtistRef(name=hated) if hated else None,
        )

    party.on("taste.submit", on_taste)
    party.bus.subscribe("voice.taste", on_voice_taste)
