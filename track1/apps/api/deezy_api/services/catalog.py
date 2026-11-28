"""Service catalogue : API publique Deezer (réelle) + base locale (cache / fixtures hors ligne).

- ``data/cache/catalog.json`` : artistes, artistes similaires, tops, titres (rempli à la volée et
  par ``make precompute`` ; versionné pour la démo hors ligne).
- ``data/cache/features.json`` : caractéristiques audio librosa par titre.
Si le réseau tombe, tout bascule sur la base locale sans erreur visible.
"""

from __future__ import annotations

import asyncio
import json
import unicodedata
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import Any, TypeVar

import structlog
import yaml
from rapidfuzz import fuzz, process

from .. import protocol as P
from ..adapters.catalog_base import Artist, CatalogError, Features, Track
from ..adapters.catalog_deezer import DeezerPublicCatalog
from ..settings import API_DIR, CACHE_DIR, Settings, get_settings

log = structlog.get_logger("catalog")
T = TypeVar("T")

CATALOG_FILE = CACHE_DIR / "catalog.json"
FEATURES_FILE = CACHE_DIR / "features.json"
SEEDS_FILE = API_DIR / "deezy_api" / "data" / "seeds.yaml"

# Énergie typique par famille (repli quand l'audio n'a pas été analysé).
GENRE_ENERGY = {
    "electro": 0.85,
    "rap": 0.74,
    "funk": 0.78,
    "rock": 0.8,
    "pop": 0.66,
    "mpb": 0.5,
    "chanson": 0.45,
    "jazz": 0.38,
    "autre": 0.6,
}
GENRE_BPM = {
    "electro": 124,
    "rap": 96,
    "funk": 112,
    "rock": 128,
    "pop": 116,
    "mpb": 100,
    "chanson": 104,
    "jazz": 92,
    "autre": 110,
}


def norm_name(s: str) -> str:
    """Nom comparable : minuscules, sans accents ni ponctuation."""
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return " ".join("".join(c if c.isalnum() else " " for c in s.lower()).split())


def best_match(name: str, candidates: list[Artist], min_score: float = 86.0) -> Artist | None:
    """Artiste dont le nom correspond vraiment (exact d'abord, sinon très proche)."""
    target = norm_name(name)
    if not target:
        return None
    for a in candidates:
        if norm_name(a.name) == target:
            return a
    scored = [(fuzz.ratio(target, norm_name(a.name)), a) for a in candidates]
    scored = [x for x in scored if x[0] >= min_score]
    return max(scored, key=lambda x: x[0])[1] if scored else None


def load_seeds() -> list[dict[str, str]]:
    data = yaml.safe_load(SEEDS_FILE.read_text(encoding="utf-8"))
    return list(data.get("artists", []))


class CatalogDB:
    """Base locale persistée en JSON."""

    def __init__(self, path: Path = CATALOG_FILE, features_path: Path = FEATURES_FILE) -> None:
        self.path = path
        self.features_path = features_path
        self.artists: dict[int, Artist] = {}
        self.related: dict[int, list[int]] = {}
        self.tops: dict[int, list[int]] = {}
        self.tracks: dict[int, Track] = {}
        self.features: dict[int, Features] = {}
        self._features_mtime = 0.0
        self._dirty = False
        self.load()

    def load(self) -> None:
        if self.path.exists():
            raw = json.loads(self.path.read_text(encoding="utf-8"))
            self.artists = {int(k): Artist(**v) for k, v in raw.get("artists", {}).items()}
            self.related = {int(k): [int(x) for x in v] for k, v in raw.get("related", {}).items()}
            self.tops = {int(k): [int(x) for x in v] for k, v in raw.get("tops", {}).items()}
            self.tracks = {int(k): Track(**v) for k, v in raw.get("tracks", {}).items()}
        self.reload_features_if_changed()

    def save(self) -> None:
        """Écrit la base en fusionnant avec le fichier (un autre processus — précalcul — écrit aussi)."""
        self.path.parent.mkdir(parents=True, exist_ok=True)
        if self.path.exists():
            try:
                disk = json.loads(self.path.read_text(encoding="utf-8"))
                for k, v in disk.get("artists", {}).items():
                    self.artists.setdefault(int(k), Artist(**v))
                for k, v in disk.get("related", {}).items():
                    self.related.setdefault(int(k), [int(x) for x in v])
                for k, v in disk.get("tops", {}).items():
                    self.tops.setdefault(int(k), [int(x) for x in v])
                for k, v in disk.get("tracks", {}).items():
                    self.tracks.setdefault(int(k), Track(**v))
            except (json.JSONDecodeError, ValueError):
                pass
        data = {
            "artists": {str(k): v.model_dump() for k, v in self.artists.items()},
            "related": {str(k): v for k, v in self.related.items()},
            "tops": {str(k): v for k, v in self.tops.items()},
            "tracks": {str(k): self._strip(v) for k, v in self.tracks.items()},
        }
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=0), encoding="utf-8")
        tmp.replace(self.path)
        self._dirty = False

    def reload_features_if_changed(self) -> bool:
        if not self.features_path.exists():
            return False
        mtime = self.features_path.stat().st_mtime
        if mtime <= self._features_mtime:
            return False
        self._features_mtime = mtime
        try:
            raw_f = json.loads(self.features_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            return False
        self.features = {int(k): Features(**v) for k, v in raw_f.items()}
        return True

    def save_features(self) -> None:
        data = {str(k): v.model_dump() for k, v in self.features.items()}
        tmp = self.features_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
        tmp.replace(self.features_path)

    @staticmethod
    def _strip(t: Track) -> dict[str, Any]:
        d = t.model_dump()
        d["preview"] = None  # URL signée qui expire : jamais persistée
        return d

    def add_artist(self, a: Artist) -> None:
        old = self.artists.get(a.id)
        if old and old.genre and not a.genre:
            a = a.model_copy(update={"genre": old.genre})
        self.artists[a.id] = a
        self._dirty = True

    def add_tracks(self, artist_id: int, tracks: list[Track]) -> None:
        for t in tracks:
            old = self.tracks.get(t.id)
            if old and old.release_date and not t.release_date:
                t = t.model_copy(update={"release_date": old.release_date})
            self.tracks[t.id] = t
        self.tops[artist_id] = [t.id for t in tracks]
        self._dirty = True

    def search(self, q: str, limit: int = 8) -> list[Artist]:
        names = {a.id: a.name for a in self.artists.values()}
        if not names or not q.strip():
            return []
        hits = process.extract(q, names, scorer=fuzz.WRatio, limit=limit, score_cutoff=78)
        return [self.artists[int(k)] for _, _, k in hits]


def estimate_features(track: Track, genre: str | None) -> Features:
    g = genre or "autre"
    bpm = track.bpm if 60 <= track.bpm <= 200 else float(GENRE_BPM.get(g, 110))
    period = 60.0 / bpm
    energy = GENRE_ENERGY.get(g, 0.6)
    if track.gain is not None:  # gain (dB, négatif) : plus fort → plus énergique
        energy = max(0.2, min(1.0, energy + (track.gain + 10.0) * 0.02))
    beats = [round(i * period, 3) for i in range(int(30 / period))]
    return Features(
        track_id=track.id,
        bpm=bpm,
        first_beat=0.0,
        beat_period=period,
        beat_times=beats,
        energy=round(energy, 3),
        sections=[0.0, 8 * 4 * period, 16 * 4 * period][: 1 + int(30 / (32 * period))],
        repetition=0.5,
        chorus_at=min(14.0, 8 * 4 * period),
        duration=30.0,
        analyzed=False,
    )


class CatalogService:
    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()
        self.db = CatalogDB()
        use_live = self.settings.catalog == "deezer_public" and not self.settings.offline
        self.live: DeezerPublicCatalog | None = DeezerPublicCatalog() if use_live else None
        self.online = use_live
        self.seed_genres: dict[str, str] = {
            s["name"].lower(): s["genre"] for s in load_seeds() if "name" in s
        }
        self._save_task: asyncio.Task[None] | None = None
        self._genre_lock = asyncio.Lock()

    # ------------------------------------------------------------ utilitaires
    async def _live(self, fn: Callable[[DeezerPublicCatalog], Awaitable[T]], fallback: T) -> T:
        if self.live is None:
            return fallback
        try:
            result = await fn(self.live)
            self.online = True
            return result
        except CatalogError as exc:
            if self.online:
                log.warning("catalog.offline", error=str(exc))
            self.online = False
            return fallback

    def _schedule_save(self) -> None:
        if self._save_task and not self._save_task.done():
            return

        async def later() -> None:
            await asyncio.sleep(2.0)
            self.db.save()

        try:
            self._save_task = asyncio.get_running_loop().create_task(later())
        except RuntimeError:
            self.db.save()

    def status(self) -> dict[str, Any]:
        return {
            "online": self.online,
            "artists": len(self.db.artists),
            "tracks": len(self.db.tracks),
            "analyzed": sum(1 for f in self.db.features.values() if f.analyzed),
            "requests": self.live.requests if self.live else 0,
            "errors": self.live.errors if self.live else 0,
        }

    # ------------------------------------------------------------- artistes
    async def search_artists(self, q: str, limit: int = 8) -> list[Artist]:
        q = q.strip()
        if not q:
            return []
        local = self.db.search(q, limit)
        hits = await self._live(lambda c: c.search_artists(q, limit), local)
        for a in hits:
            a.genre = a.genre or self.seed_genres.get(a.name.lower()) or self._known_genre(a.id)
            self.db.add_artist(a)
        if hits is not local:
            self._schedule_save()
        return hits

    def _known_genre(self, artist_id: int) -> str | None:
        a = self.db.artists.get(artist_id)
        return a.genre if a else None

    async def resolve_artist(self, ref: P.ArtistRef) -> Artist | None:
        if ref.id and ref.id in self.db.artists:
            return self.db.artists[ref.id]
        if ref.id:
            a = await self._live(lambda c: c.artist(ref.id or 0), None)
            if a:
                a.genre = self.seed_genres.get(a.name.lower())
                self.db.add_artist(a)
                return a
        hits = await self.search_artists(ref.name, 5)
        return best_match(ref.name, hits)

    async def genre_of(self, artist_id: int) -> str:
        a = self.db.artists.get(artist_id)
        if a and a.genre:
            return a.genre
        if a and a.name.lower() in self.seed_genres:
            a.genre = self.seed_genres[a.name.lower()]
            return a.genre
        async with self._genre_lock:
            g = await self._live(lambda c: c.artist_genre(artist_id), None)
        genre = g or "autre"
        if a:
            a.genre = genre
            self._schedule_save()
        return genre

    async def related(self, artist_id: int, limit: int = 10) -> list[Artist]:
        if artist_id in self.db.related:
            return [self.db.artists[i] for i in self.db.related[artist_id] if i in self.db.artists][
                :limit
            ]
        no_artists: list[Artist] = []
        rel = await self._live(lambda c: c.related(artist_id, limit), no_artists)
        if rel:
            for a in rel:
                self.db.add_artist(a)
            self.db.related[artist_id] = [a.id for a in rel]
            self._schedule_save()
        return rel

    async def top_tracks(self, artist_id: int, limit: int = 10) -> list[Track]:
        if artist_id in self.db.tops and len(self.db.tops[artist_id]) >= min(limit, 5):
            return [self.db.tracks[i] for i in self.db.tops[artist_id] if i in self.db.tracks][
                :limit
            ]
        no_tracks: list[Track] = []
        tops = await self._live(lambda c: c.top_tracks(artist_id, limit), no_tracks)
        if tops:
            self.db.add_tracks(artist_id, tops)
            self._schedule_save()
        return tops

    async def suggestions(self, lang: str = "fr", limit: int = 18) -> list[Artist]:
        """Artistes proposés en chips à l'onboarding (graines, ordonnées selon la langue)."""
        seeds = load_seeds()
        order = {"fr": ["fr", "intl", "br"], "pt": ["br", "intl", "fr"]}.get(lang, ["fr", "intl"])
        seeds.sort(
            key=lambda s: order.index(s.get("market", "intl")) if s.get("market") in order else 9
        )
        out: list[Artist] = []
        by_name = {a.name.lower(): a for a in self.db.artists.values()}
        for s in seeds[:limit]:
            a = by_name.get(s["name"].lower())
            if a is None and self.live is not None:
                a = best_match(s["name"], await self.search_artists(s["name"], 3))
            if a is None:
                a = Artist(id=0, name=s["name"], genre=s["genre"])
            a.genre = s["genre"]
            out.append(a)
        return out

    # ---------------------------------------------------------------- titres
    async def track(self, track_id: int, fresh: bool = False) -> Track | None:
        """Titre ; ``fresh`` rafraîchit l'URL d'extrait (elles expirent)."""
        cached = self.db.tracks.get(track_id)
        if cached and not fresh and cached.release_date:
            return cached
        t = await self._live(lambda c: c.track(track_id), None)
        if t:
            self.db.tracks[track_id] = t
            self._schedule_save()
            return t
        return cached

    def maybe_reload(self) -> None:
        """Recharge les caractéristiques audio si ``make precompute`` les a mises à jour."""
        if self.db.reload_features_if_changed():
            log.info("catalog.features_reloaded", count=len(self.db.features))
            self.db.load()

    def features(self, track_id: int) -> Features:
        f = self.db.features.get(track_id)
        if f:
            return f
        t = self.db.tracks.get(track_id)
        genre = self._known_genre(t.artist_id) if t else None
        est = estimate_features(
            t or Track(id=track_id, title="", artist_id=0, artist_name=""), genre
        )
        return est

    def _play_ms(self, t: Track, f: Features) -> int:
        """Durée jouée : extrait 30 s, ou titre complet (plafonné) avec le lecteur SDK Deezer."""
        if self.settings.player == "sdk" and t.duration > 0:
            cap = self.settings.sdk_track_seconds
            seconds = min(float(t.duration), cap) if cap > 0 else float(t.duration)
            return int(seconds * 1000)
        return int(min(30.0, f.duration or 30.0) * 1000)

    def track_info(self, t: Track) -> P.TrackInfo:
        f = self.features(t.id)
        return P.TrackInfo(
            id=t.id,
            title=t.title,
            artist=t.artist_name,
            artist_id=t.artist_id,
            album=t.album_title,
            cover=t.cover,
            audio_url=f"/api/audio/preview/{t.id}",
            duration_ms=self._play_ms(t, f),
            bpm=round(f.bpm, 1),
            energy=f.energy,
            release_year=t.release_year,
            first_beat=f.first_beat,
            beat_period=f.beat_period,
            beat_times=f.beat_times[:96],
            sections=f.sections,
            chorus_at=f.chorus_at,
        )

    def all_tracks(self) -> list[Track]:
        return list(self.db.tracks.values())

    async def chart(self, limit: int = 30) -> list[Track]:
        no_tracks: list[Track] = []
        tracks = await self._live(lambda c: c.chart(limit), no_tracks)
        for t in tracks:
            self.db.tracks[t.id] = t
            if t.artist_id not in self.db.artists:
                self.db.add_artist(Artist(id=t.artist_id, name=t.artist_name))
        if tracks:
            self._schedule_save()
        return tracks


_service: CatalogService | None = None


def catalog() -> CatalogService:
    global _service
    if _service is None:
        _service = CatalogService()
    return _service


def reset_catalog_for_tests() -> None:
    global _service
    _service = None
