"""Modèles et interface du catalogue musical."""

from __future__ import annotations

from typing import Protocol

from pydantic import BaseModel, Field

GENRES = ("pop", "rap", "electro", "rock", "funk", "mpb", "chanson", "jazz", "autre")

# Genres Deezer (album.genres) → nos familles.
DEEZER_GENRE_MAP: dict[str, str] = {
    "pop": "pop",
    "pop internationale": "pop",
    "k-pop": "pop",
    "variété internationale": "pop",
    "rap/hip hop": "rap",
    "rap français": "rap",
    "hip hop": "rap",
    "trap": "rap",
    "dance": "electro",
    "electro": "electro",
    "techno/house": "electro",
    "house": "electro",
    "rock": "rock",
    "alternative": "rock",
    "indie rock": "rock",
    "metal": "rock",
    "hard rock": "rock",
    "r&b": "funk",
    "soul & funk": "funk",
    "soul": "funk",
    "disco": "funk",
    "reggae": "funk",
    "afro": "funk",
    "latin music": "funk",
    "reggaeton": "funk",
    "musique brésilienne": "mpb",
    "brazilian music": "mpb",
    "mpb": "mpb",
    "samba": "mpb",
    "bossa nova": "mpb",
    "sertanejo": "mpb",
    "chanson française": "chanson",
    "variété française": "chanson",
    "jazz": "jazz",
    "blues": "jazz",
    "classique": "jazz",
}


def map_deezer_genre(name: str | None) -> str:
    if not name:
        return "autre"
    key = name.strip().lower()
    if key in DEEZER_GENRE_MAP:
        return DEEZER_GENRE_MAP[key]
    for k, v in DEEZER_GENRE_MAP.items():
        if k in key:
            return v
    return "autre"


class Artist(BaseModel):
    id: int
    name: str
    picture: str | None = None
    genre: str | None = None
    fans: int | None = None


class Track(BaseModel):
    id: int
    title: str
    artist_id: int
    artist_name: str
    album_id: int | None = None
    album_title: str = ""
    cover: str | None = None
    preview: str | None = None
    duration: int = 0
    bpm: float = 0.0
    gain: float | None = None
    release_date: str | None = None
    rank: int = 0
    explicit: bool = False

    @property
    def release_year(self) -> int | None:
        if self.release_date and len(self.release_date) >= 4 and self.release_date[:4].isdigit():
            year = int(self.release_date[:4])
            return year if year > 1900 else None
        return None


class Features(BaseModel):
    """Caractéristiques audio d'un extrait (calculées par librosa ou estimées)."""

    track_id: int
    bpm: float = 120.0
    first_beat: float = 0.0
    beat_period: float = 0.5
    beat_times: list[float] = Field(default_factory=list)
    energy: float = 0.5
    sections: list[float] = Field(default_factory=list)
    repetition: float = 0.5
    chorus_at: float | None = None
    duration: float = 30.0
    analyzed: bool = False

    @property
    def n_sections(self) -> int:
        return len(self.sections)


class CatalogError(RuntimeError):
    pass


class CatalogAdapter(Protocol):
    name: str

    async def search_artists(self, q: str, limit: int = 8) -> list[Artist]: ...

    async def artist(self, artist_id: int) -> Artist | None: ...

    async def related(self, artist_id: int, limit: int = 10) -> list[Artist]: ...

    async def top_tracks(self, artist_id: int, limit: int = 10) -> list[Track]: ...

    async def track(self, track_id: int) -> Track | None: ...

    async def chart(self, limit: int = 30) -> list[Track]: ...

    async def artist_genre(self, artist_id: int) -> str | None: ...
