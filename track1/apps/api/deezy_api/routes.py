"""Routes REST annexes (catalogue, audio, Deezy, replays, scénarios, sessions)."""

from __future__ import annotations

import asyncio
import re
from typing import Any

import httpx
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel

from . import db
from . import protocol as P
from .services import deezy as deezy_service
from .services.catalog import catalog
from .services.clock import now_ms
from .services.dj_voice import TTS_CACHE
from .services.recorder import list_sessions
from .services.replay import load_replay
from .services.session import registry
from .services.simulator import list_scenarios
from .settings import CACHE_DIR

AUDIO_DIR = CACHE_DIR / "audio"

router = APIRouter(prefix="/api")


# ---------------------------------------------------------------- voix du DJ (Gradium)
@router.get("/tts/{say_id}.wav")
async def tts_audio(say_id: str) -> Response:
    wav = TTS_CACHE.get(say_id)
    if wav is None:
        raise HTTPException(status_code=404, detail="réplique inconnue ou expirée")
    return Response(content=wav, media_type="audio/wav", headers={"Cache-Control": "no-store"})


# ---------------------------------------------------------------- catalogue
@router.get("/catalog/artists")
async def search_artists(q: str = Query("", max_length=80)) -> list[dict[str, Any]]:
    hits = await catalog().search_artists(q, limit=8)
    return [{"id": a.id, "name": a.name, "picture": a.picture, "genre": a.genre} for a in hits]


# ------------------------------------------------- profil Deezer public d'un invité
# Les téléphones ne peuvent pas passer par la connexion Deezer (un seul callback enregistré :
# localhost). L'invité retrouve donc son profil public (pseudo ou lien de partage) et ses
# artistes favoris arrivent par l'API publique, sans mot de passe.
DEEZER_API = "https://api.deezer.com"
PROFILE_RE = re.compile(r"deezer\.com/(?:[a-z]{2}/)?profile/(\d+)")


async def _deezer_get(path: str, **params: Any) -> dict[str, Any]:
    data: dict[str, Any] = {}
    async with httpx.AsyncClient(timeout=6.0, follow_redirects=True) as client:
        for attempt in range(3):
            res = await client.get(f"{DEEZER_API}{path}", params=params)
            data = res.json() if res.status_code == 200 else {}
            # quota de l'API publique (50 requêtes / 5 s) : on réessaie un peu plus tard
            if (data.get("error") or {}).get("code") == 4 and attempt < 2:
                await asyncio.sleep(1.0 + attempt)
                continue
            break
    if "error" in data:
        raise HTTPException(404, "profil Deezer introuvable ou privé")
    return data


async def _profile_id_from_link(text: str) -> str | None:
    m = PROFILE_RE.search(text)
    if m:
        return m.group(1)
    if "deezer.page.link" in text or "link.deezer.com" in text:
        url = re.search(r"https?://\S+", text)
        if url:
            try:
                async with httpx.AsyncClient(timeout=6.0, follow_redirects=True) as client:
                    res = await client.get(url.group(0))
                m = PROFILE_RE.search(str(res.url)) or PROFILE_RE.search(res.text[:20000])
            except httpx.HTTPError:
                return None
            return m.group(1) if m else None
    return None


@router.get("/deezer-profile/search")
async def deezer_profile_search(q: str = Query("", max_length=200)) -> list[dict[str, Any]]:
    """Pseudo ou lien de profil → profils Deezer publics correspondants."""
    q = q.strip()
    if len(q) < 2:
        return []
    pid = await _profile_id_from_link(q) or (q if q.isdigit() else None)
    if pid:
        u = await _deezer_get(f"/user/{pid}")
        return [{"id": str(u["id"]), "name": u.get("name", ""), "picture": u.get("picture_medium")}]
    data = await _deezer_get("/search/user", q=q, limit=8)
    return [
        {"id": str(u["id"]), "name": u.get("name", ""), "picture": u.get("picture_medium")}
        for u in data.get("data", [])
    ]


@router.get("/deezer-profile/{user_id}/artists")
async def deezer_profile_artists(user_id: str) -> list[dict[str, Any]]:
    """Artistes favoris publics d'un profil Deezer (ceux de son « Coup de cœur »)."""
    if not user_id.isdigit():
        raise HTTPException(400, "identifiant de profil invalide")
    data = await _deezer_get(f"/user/{user_id}/artists", limit=30)
    return [
        {"id": int(a["id"]), "name": a.get("name", ""), "picture": a.get("picture_medium")}
        for a in data.get("data", [])
    ]


@router.get("/catalog/suggestions")
async def suggestions(lang: str = "fr") -> list[dict[str, Any]]:
    artists = await catalog().suggestions(lang)
    return [
        {"id": a.id or None, "name": a.name, "picture": a.picture, "genre": a.genre}
        for a in artists
    ]


@router.get("/catalog/tracks")
async def tracks(q: str = Query("", max_length=80), limit: int = 30) -> list[dict[str, Any]]:
    """Titres connus (cache), pour le forçage de titre dans la Console."""
    cat = catalog()
    items = cat.all_tracks()
    if q:
        ql = q.lower()
        items = [t for t in items if ql in t.title.lower() or ql in t.artist_name.lower()]
    items.sort(key=lambda t: -t.rank)
    out = []
    for t in items[:limit]:
        f = cat.features(t.id)
        out.append(
            {
                "id": t.id,
                "title": t.title,
                "artist": t.artist_name,
                "cover": t.cover,
                "bpm": round(f.bpm),
                "energy": f.energy,
                "analyzed": f.analyzed,
            }
        )
    return out


@router.get("/audio/preview/{track_id}")
async def audio_preview(track_id: int) -> FileResponse:
    """Proxy des extraits 30 s avec cache disque (même origine → WebAudio et analyse)."""
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    path = AUDIO_DIR / f"{track_id}.mp3"
    if not path.exists() or path.stat().st_size < 10_000:
        t = await catalog().track(track_id, fresh=True)
        if t is None or not t.preview:
            raise HTTPException(404, "Extrait indisponible")
        try:
            async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
                res = await client.get(t.preview)
                res.raise_for_status()
        except httpx.HTTPError as exc:
            raise HTTPException(502, "Extrait injoignable") from exc
        tmp = path.with_suffix(".tmp")
        tmp.write_bytes(res.content)
        tmp.replace(path)
    return FileResponse(
        path, media_type="audio/mpeg", headers={"Cache-Control": "public, max-age=86400"}
    )


@router.get("/cover/{track_id}")
async def track_cover(track_id: int) -> FileResponse:
    """Proxy même origine des pochettes Deezer avec cache disque (export PNG Story sans CORS)."""
    from .settings import CACHE_DIR

    covers_dir = CACHE_DIR / "covers"
    covers_dir.mkdir(parents=True, exist_ok=True)
    path = covers_dir / f"{track_id}.jpg"
    if not path.exists() or path.stat().st_size < 500:
        t = await catalog().track(track_id)
        if t is None or not t.cover:
            raise HTTPException(404, "Pochette indisponible")
        try:
            async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
                res = await client.get(t.cover)
                res.raise_for_status()
        except httpx.HTTPError as exc:
            raise HTTPException(502, "Pochette injoignable") from exc
        tmp = path.with_suffix(".tmp")
        tmp.write_bytes(res.content)
        tmp.replace(path)
    return FileResponse(
        path, media_type="image/jpeg", headers={"Cache-Control": "public, max-age=86400"}
    )


@router.get("/catalog/status")
async def catalog_status() -> dict[str, Any]:
    return catalog().status()


# -------------------------------------------------------------------- Deezy
class DeezyIn(BaseModel):
    id: str | None = None
    name: str
    shape: P.Shape | None = None
    character: P.Character | None = None
    primary: str | None = None


def _profile_out(p: db.DeezyProfile) -> dict[str, Any]:
    dna = p.dna
    return {
        "id": p.id,
        "name": p.name,
        "dna": dna,
        "xp": p.xp,
        "level": deezy_service.level_for(p.xp),
        "accessories": p.accessories,
        "parties": p.parties,
        "catalog": {k: {"label": v[0], "how": v[1]} for k, v in deezy_service.ACCESSORIES.items()},
    }


@router.get("/deezy/{deezy_id}")
async def get_deezy(deezy_id: str) -> dict[str, Any]:
    prof = db.get_profile(deezy_id)
    if prof is None:
        raise HTTPException(404, "Deezy introuvable")
    return _profile_out(prof)


@router.post("/deezy")
async def upsert_deezy(body: DeezyIn) -> dict[str, Any]:
    pid = body.id or deezy_service.new_deezy_id()
    prof = db.get_profile(pid) or db.DeezyProfile(id=pid, name=body.name, created_at=now_ms())
    prof.name = body.name.strip()[:24] or prof.name
    dna = prof.dna
    if not dna:
        dna = deezy_service.compute_dna(
            pid, [], [], body.shape, body.primary, character=body.character
        ).model_dump(by_alias=True)
    if body.shape:
        dna["shape"] = body.shape
    if body.primary:
        dna["primary"] = body.primary
    if body.character:
        dna["character"] = body.character
    prof.dna_json = P.DeezyDNA.model_validate(dna).model_dump_json(by_alias=True)
    prof.updated_at = now_ms()
    return _profile_out(db.save_profile(prof))


# ------------------------------------------------------ scénarios / sessions
@router.get("/scenarios")
async def scenarios() -> list[dict[str, Any]]:
    return list_scenarios()


@router.get("/sessions")
async def sessions() -> list[dict[str, Any]]:
    return list_sessions()


# -------------------------------------------------------------------- Replay
@router.post("/parties/{code}/replay")
async def build_party_replay(code: str) -> dict[str, Any]:
    party = registry.get(code.upper())
    if party is None:
        raise HTTPException(404, "Soirée introuvable")
    svc = party.services.get("replay")
    if svc is None:
        raise HTTPException(503, "Service replay indisponible")
    res: dict[str, Any] = svc.build_summary()
    return res


@router.post("/replays/{replay_id}/deezer-playlist")
async def save_replay_to_deezer(replay_id: str) -> dict[str, Any]:
    """Enregistre la playlist « Notre soirée » sur le compte Deezer de la Scène (une seule fois)."""
    from .services.deezer_playlist import PlaylistError, save_party_playlist
    from .services.replay import save_replay

    data = load_replay(replay_id)
    if data is None:
        raise HTTPException(404, "Replay introuvable")
    existing = data.get("deezerPlaylist")
    if isinstance(existing, dict) and existing.get("url"):
        return existing
    tracks = [int(t["id"]) for t in data.get("playlist", []) if str(t.get("id", "")).isdigit()]
    code = str(data.get("code") or replay_id.split("-")[0])
    try:
        saved = await save_party_playlist(
            f"Notre soirée Deezy · {code}",
            "Les titres qui ont fait vibrer la salle, choisis par Deezy, le DJ qui écoute la salle.",
            tracks,
        )
    except PlaylistError as exc:
        raise HTTPException(409, str(exc)) from exc
    data["deezerPlaylist"] = saved
    save_replay(replay_id, data)
    return saved


@router.get("/replays/{replay_id}")
async def get_replay(replay_id: str) -> dict[str, Any]:
    saved = load_replay(replay_id)
    if saved is not None:
        return saved
    # Si replay_id est un code de soirée active, on génère le bilan à la volée
    party = registry.get(replay_id.upper())
    if party is not None and "replay" in party.services:
        res: dict[str, Any] = party.services["replay"].build_summary(replay_id=party.code)
        return res
    raise HTTPException(404, "Replay introuvable")


# ----------------------------------------------------------- Rapport artiste
@router.get("/tracks/{track_id}/report")
async def artist_track_report(track_id: int) -> dict[str, Any]:
    cat = catalog()
    track = cat.db.tracks.get(track_id)
    if track is None:
        raise HTTPException(404, "Titre introuvable dans le catalogue local")
    feats = cat.features(track_id)
    # Agrège les données live de toutes les soirées actives ayant joué ce titre
    samples: list[dict[str, float]] = []
    vetos = 0
    for party in registry.all():
        svc = party.services.get("bonus")
        if svc is not None:
            rep = svc.track_report(track_id)
            samples.extend(rep["timeline"])
            vetos += int(rep["vetos"])
    avg_u = (
        round(sum(p["u"] for p in samples) / len(samples), 1)
        if samples
        else round(feats.energy * 78, 1)
    )
    peak_u = round(max((p["u"] for p in samples), default=min(96.0, feats.energy * 94)), 1)
    return {
        "track": {
            "id": track.id,
            "title": track.title,
            "artist": track.artist_name,
            "cover": track.cover,
            "bpm": round(feats.bpm),
            "energy": round(feats.energy, 2),
            "releaseYear": track.release_year,
        },
        "avgUnisson": avg_u,
        "peakUnisson": peak_u,
        "vetos": vetos,
        "liveSamples": len(samples),
        "timeline": samples[:120],
    }
