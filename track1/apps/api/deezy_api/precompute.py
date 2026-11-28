"""make precompute — remplit data/cache depuis l'API publique Deezer puis analyse l'audio.

1. Graines (≈ 40 artistes FR/BR/international) → artistes similaires → tops (≈ 600 titres).
2. /track/{id} pour chaque titre (année, BPM, gain, URL d'extrait fraîche).
3. Téléchargement des extraits dans data/cache/audio/.
4. Analyse librosa (grille de temps, BPM, énergie, sections, répétitions, refrain).

Reprise possible : ce qui est déjà en cache n'est ni re-téléchargé ni ré-analysé.
Options : --max-tracks 600 --related 6 --top 10 --related-top 5 --workers 6 --no-audio
"""

from __future__ import annotations

import argparse
import asyncio
import os
import time
from concurrent.futures import ProcessPoolExecutor

import httpx

from .adapters.catalog_base import Artist, Features
from .services.audio_features import analyze_safe
from .services.catalog import CatalogService, best_match, load_seeds
from .settings import CACHE_DIR

AUDIO_DIR = CACHE_DIR / "audio"


def say(msg: str) -> None:
    print(f"[{time.strftime('%H:%M:%S')}] {msg}", flush=True)


async def build_catalog(
    cat: CatalogService, n_related: int, n_top: int, n_rel_top: int, max_tracks: int
) -> list[int]:
    seeds = load_seeds()
    track_ids: list[int] = []
    seed_artists: list[Artist] = []
    for s in seeds:
        hits = await cat.search_artists(s["name"], 5)
        a = best_match(s["name"], hits)
        if a is None:
            say(f"  ✗ graine introuvable : {s['name']}")
            continue
        a.genre = s["genre"]
        cat.db.add_artist(a)
        seed_artists.append(a)
    say(f"{len(seed_artists)} graines résolues")
    for a in seed_artists:
        tops = await cat.top_tracks(a.id, n_top)
        track_ids.extend(t.id for t in tops)
        rel = await cat.related(a.id, n_related)
        for r in rel:
            if not cat.db.artists[r.id].genre:
                cat.db.artists[r.id].genre = a.genre  # le similaire hérite du genre de sa graine
            rt = await cat.top_tracks(r.id, n_rel_top)
            track_ids.extend(t.id for t in rt)
        say(f"  {a.name} : {len(tops)} tops, {len(rel)} similaires → {len(set(track_ids))} titres")
        if len(set(track_ids)) >= max_tracks:
            break
    cat.db.save()
    return list(dict.fromkeys(track_ids))[:max_tracks]


async def enrich_tracks(cat: CatalogService, ids: list[int]) -> None:
    done = 0
    for tid in ids:
        t = cat.db.tracks.get(tid)
        if t and t.release_date:
            continue
        await cat.track(tid, fresh=True)
        done += 1
        if done % 50 == 0:
            say(f"  détails : {done} titres")
            cat.db.save()
    cat.db.save()


async def download(cat: CatalogService, ids: list[int]) -> list[int]:
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    ok: list[int] = []
    sem = asyncio.Semaphore(6)
    async with httpx.AsyncClient(timeout=20.0, follow_redirects=True) as client:

        async def one(tid: int) -> None:
            path = AUDIO_DIR / f"{tid}.mp3"
            if path.exists() and path.stat().st_size > 10_000:
                ok.append(tid)
                return
            async with sem:
                t = await cat.track(tid, fresh=True)
                if not t or not t.preview:
                    return
                try:
                    r = await client.get(t.preview)
                    r.raise_for_status()
                    path.write_bytes(r.content)
                    ok.append(tid)
                except httpx.HTTPError:
                    pass

        await asyncio.gather(*(one(t) for t in ids))
    return ok


def analyze_all(cat: CatalogService, ids: list[int], workers: int) -> None:
    todo = [
        (
            str(AUDIO_DIR / f"{tid}.mp3"),
            tid,
            float(cat.db.tracks[tid].bpm if tid in cat.db.tracks else 0.0),
        )
        for tid in ids
        if not (cat.db.features.get(tid) and cat.db.features[tid].analyzed)
    ]
    say(f"analyse librosa de {len(todo)} extraits ({workers} processus)…")
    done = 0
    with ProcessPoolExecutor(max_workers=workers) as ex:
        for res in ex.map(analyze_safe, todo, chunksize=4):
            done += 1
            if res and "error" not in res:
                f = Features(**res)
                cat.db.features[f.track_id] = f
            if done % 25 == 0:
                say(f"  {done}/{len(todo)} analysés")
                cat.db.save_features()
    cat.db.save_features()


def calibrate(cat: CatalogService) -> None:
    """Énergie et répétition en rangs percentiles (0,1–0,95) sur tout le catalogue analysé :
    les valeurs brutes librosa sont tassées, le DJ a besoin d'écarts lisibles."""
    feats = [f for f in cat.db.features.values() if f.analyzed]
    if len(feats) < 10:
        return
    for key in ("energy", "repetition"):
        raw_key = f"_{key}_raw"
        vals = sorted(getattr(f, raw_key, None) or getattr(f, key) for f in feats)
        for f in feats:
            raw = getattr(f, raw_key, None) or getattr(f, key)
            rank = sum(1 for v in vals if v <= raw) / len(vals)
            setattr(f, key, round(0.1 + 0.85 * rank, 3))
    cat.db.save_features()
    say("calibration énergie/répétition faite")


async def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--max-tracks", type=int, default=600)
    ap.add_argument("--related", type=int, default=6)
    ap.add_argument("--top", type=int, default=10)
    ap.add_argument("--related-top", type=int, default=5)
    ap.add_argument("--workers", type=int, default=max(1, (os.cpu_count() or 2) // 2))
    ap.add_argument("--no-audio", action="store_true")
    args = ap.parse_args()

    os.environ.setdefault("CATALOG", "deezer_public")
    cat = CatalogService()
    if cat.live is None:
        say("CATALOG=fixtures ou OFFLINE=1 : rien à faire")
        return
    say("1/4 catalogue")
    ids = await build_catalog(cat, args.related, args.top, args.related_top, args.max_tracks)
    say(f"2/4 détails de {len(ids)} titres")
    await enrich_tracks(cat, ids)
    if args.no_audio:
        return
    say("3/4 extraits")
    ok = await download(cat, ids)
    say(f"   {len(ok)} extraits en cache")
    say("4/4 analyse")
    analyze_all(cat, ok, args.workers)
    calibrate(cat)
    cat.db.save()
    analyzed = sum(1 for f in cat.db.features.values() if f.analyzed)
    say(f"terminé : {len(cat.db.tracks)} titres, {analyzed} analysés")
    await cat.live.aclose()


if __name__ == "__main__":
    asyncio.run(main())
