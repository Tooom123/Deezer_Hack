"""Adaptateur réel : API publique Deezer (api.deezer.com, sans clé), avec cache disque.

Appels uniquement depuis le back (pas de CORS côté navigateur). Les URL d'extraits
expirent : ``track()`` n'utilise jamais le cache au-delà d'une heure.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import time
from pathlib import Path
from typing import Any

import httpx
import structlog

from ..settings import CACHE_DIR
from .catalog_base import Artist, CatalogError, Track, map_deezer_genre

log = structlog.get_logger("catalog.deezer")

BASE = "https://api.deezer.com"
HTTP_CACHE = CACHE_DIR / "http"

TTL_SEARCH = 24 * 3600
TTL_STATIC = 7 * 24 * 3600
TTL_TRACK = 3600  # les URL d'extraits sont signées et expirent


def artist_from(d: dict[str, Any], genre: str | None = None) -> Artist:
    return Artist(
        id=int(d["id"]),
        name=str(d.get("name", "")),
        picture=d.get("picture_medium") or d.get("picture"),
        genre=genre,
        fans=d.get("nb_fan"),
    )


def track_from(d: dict[str, Any]) -> Track:
    artist = d.get("artist") or {}
    album = d.get("album") or {}
    return Track(
        id=int(d["id"]),
        title=str(d.get("title_short") or d.get("title") or ""),
        artist_id=int(artist.get("id", 0)),
        artist_name=str(artist.get("name", "")),
        album_id=album.get("id"),
        album_title=str(album.get("title", "")),
        cover=album.get("cover_medium") or album.get("cover"),
        preview=d.get("preview") or None,
        duration=int(d.get("duration") or 0),
        bpm=float(d.get("bpm") or 0.0),
        gain=d.get("gain"),
        release_date=d.get("release_date") or album.get("release_date"),
        rank=int(d.get("rank") or 0),
        explicit=bool(d.get("explicit_lyrics", False)),
    )


class DeezerPublicCatalog:
    name = "deezer_public"

    def __init__(self, cache_dir: Path = HTTP_CACHE, min_interval: float = 0.12) -> None:
        self.cache_dir = cache_dir
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self._client: httpx.AsyncClient | None = None
        self._lock = asyncio.Lock()
        self._min_interval = min_interval  # ≈ 8 req/s, sous la limite de 50 req / 5 s
        self._last = 0.0
        self.requests = 0
        self.errors = 0
        self.last_error: str | None = None

    def client(self) -> httpx.AsyncClient:
        if self._client is None:
            self._client = httpx.AsyncClient(
                base_url=BASE, timeout=httpx.Timeout(6.0, connect=4.0), follow_redirects=True
            )
        return self._client

    async def aclose(self) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    def _cache_path(self, path: str, params: dict[str, Any]) -> Path:
        key = path + "?" + json.dumps(params, sort_keys=True)
        return self.cache_dir / (hashlib.sha1(key.encode()).hexdigest() + ".json")

    async def get(
        self, path: str, params: dict[str, Any] | None = None, ttl: int = TTL_STATIC
    ) -> Any:
        params = params or {}
        cp = self._cache_path(path, params)
        if cp.exists() and time.time() - cp.stat().st_mtime < ttl:
            try:
                return json.loads(cp.read_text(encoding="utf-8"))
            except json.JSONDecodeError:
                cp.unlink(missing_ok=True)
        async with self._lock:
            wait = self._min_interval - (time.monotonic() - self._last)
            if wait > 0:
                await asyncio.sleep(wait)
            self._last = time.monotonic()
        try:
            self.requests += 1
            res = await self.client().get(path, params=params)
            res.raise_for_status()
            data = res.json()
        except (httpx.HTTPError, ValueError) as exc:
            self.errors += 1
            self.last_error = str(exc)
            if cp.exists():  # cache périmé plutôt que rien
                return json.loads(cp.read_text(encoding="utf-8"))
            raise CatalogError(f"Deezer injoignable : {exc}") from exc
        if isinstance(data, dict) and "error" in data:
            err = data["error"]
            self.errors += 1
            self.last_error = str(err)
            if isinstance(err, dict) and err.get("code") == 4:  # quota : on réessaie une fois
                await asyncio.sleep(1.2)
                return await self.get(path, params, ttl=0)
            raise CatalogError(f"Erreur Deezer : {err}")
        cp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        return data

    async def search_artists(self, q: str, limit: int = 8) -> list[Artist]:
        data = await self.get("/search/artist", {"q": q, "limit": limit}, ttl=TTL_SEARCH)
        return [artist_from(d) for d in data.get("data", [])][:limit]

    async def artist(self, artist_id: int) -> Artist | None:
        data = await self.get(f"/artist/{artist_id}")
        return artist_from(data) if data.get("id") else None

    async def related(self, artist_id: int, limit: int = 10) -> list[Artist]:
        data = await self.get(f"/artist/{artist_id}/related", {"limit": limit})
        return [artist_from(d) for d in data.get("data", [])][:limit]

    async def top_tracks(self, artist_id: int, limit: int = 10) -> list[Track]:
        data = await self.get(f"/artist/{artist_id}/top", {"limit": limit})
        return [track_from(d) for d in data.get("data", []) if d.get("readable", True)]

    async def track(self, track_id: int) -> Track | None:
        data = await self.get(f"/track/{track_id}", ttl=TTL_TRACK)
        return track_from(data) if data.get("id") else None

    async def chart(self, limit: int = 30) -> list[Track]:
        data = await self.get("/chart/0/tracks", {"limit": limit}, ttl=TTL_SEARCH)
        return [track_from(d) for d in data.get("data", [])]

    async def artist_genre(self, artist_id: int) -> str | None:
        """Genre via l'album du titre le plus écouté (l'objet artiste n'a pas de genre)."""
        tops = await self.top_tracks(artist_id, limit=3)
        for t in tops:
            if not t.album_id:
                continue
            album = await self.get(f"/album/{t.album_id}")
            genres = (album.get("genres") or {}).get("data") or []
            if genres:
                return map_deezer_genre(genres[0].get("name"))
            if album.get("genre_id"):
                g = await self.get(f"/genre/{album['genre_id']}")
                return map_deezer_genre(g.get("name"))
        return None
