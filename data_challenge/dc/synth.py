"""Synthetic stand-in for the Deezer data, same files and schemas, for machines without the real dataset (Devin VMs).

Writes the raw-format inputs that the real pipeline reads, then you run the real pipeline on them:
  data/cache/{playlists,tracks_dict,interactions}.parquet     (what eda/build_cache.py would produce)
  data/playlists/test-input/playlists_test_input-000000000000.parquet (+ -controls-v1)
  data/playlists/train/playlists_train-controls-v1.parquet
  data/tracks/tracks_metadata-part-0001.parquet
Usage (cwd data_challenge, or through run.sh):
  uv run python -m dc.synth && uv run python -m dc.split && uv run python -m dc.build_inv && uv run python -m dc.build_meta
Refuses to run when the real training files are present.

Structure, so that generators have something to find: genres -> artists -> albums -> tracks with Zipf popularity;
a playlist picks a genre (its title is a noisy genre name), then walks: same artist as the previous track (p=0.28),
the next track of a "genre chain" (sequential signal, p=0.25), a popular track of its genre, or a neighbour genre.
5 % of playlists copy the prefix of an earlier playlist (near-duplicates). Embeddings = genre centroid + noise,
missing for 40 % of tracks. Scale (default): 160k playlists, 200k tracks; real data is 1M / 8.3M.
"""
import os
import sys

import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq

from dc.common import CACHE, DATA

if (DATA / "playlists/train/playlists_train-part-0001.parquet").exists():
    sys.exit("real data present: dc.synth refuses to overwrite it")

N_PL = int(os.environ.get("SYN_PLAYLISTS", 160_000))
N_TR = int(os.environ.get("SYN_TRACKS", 200_000))
N_GENRE = 400
rng = np.random.default_rng(1234)

# ---------- catalogue
genre = rng.integers(0, N_GENRE, N_TR)
n_art = N_TR // 12
art_genre = rng.integers(0, N_GENRE, n_art)
artist = np.empty(N_TR, np.int64)
for g in range(N_GENRE):                                   # artists of the track's genre
    idx = np.where(genre == g)[0]
    arts = np.where(art_genre == g)[0]
    if len(arts) == 0:
        arts = rng.integers(0, n_art, 1)
    artist[idx] = rng.choice(arts, len(idx))
album = artist * 4 + rng.integers(0, 4, N_TR)
pop = rng.zipf(1.6, N_TR).astype(np.float64)
pop = np.minimum(pop, 5000)
by_genre = [np.where(genre == g)[0] for g in range(N_GENRE)]
by_genre_p = [pop[i] / pop[i].sum() for i in by_genre]
by_artist = {}
for t, a in enumerate(artist):
    by_artist.setdefault(int(a), []).append(t)
by_artist = {a: np.asarray(v) for a, v in by_artist.items()}
chain_next = np.empty(N_TR, np.int64)                      # a fixed "what usually comes next" per track
for g in range(N_GENRE):
    idx = by_genre[g]
    chain_next[idx] = idx[np.minimum(np.searchsorted(np.cumsum(by_genre_p[g]), rng.random(len(idx))), len(idx) - 1)]
neigh = (np.arange(N_GENRE) + rng.integers(1, 4, N_GENRE)) % N_GENRE
WORDS = ["chill", "rap", "rock", "summer", "workout", "love", "party", "jazz", "road trip", "sad", "classique", "électro",
         "année 80", "running", "dodo", "soirée", "rnb", "metal", "pop", "zouk"]
gname = [f"{WORDS[g % len(WORDS)]} {g // len(WORDS)}" if g >= len(WORDS) else WORDS[g] for g in range(N_GENRE)]


def noisy_title(g):
    t = gname[g]
    u = rng.random()
    if u < 0.15:
        t = t + " " + str(rng.integers(2000, 2026))
    elif u < 0.25:
        t = t + " ❤️"
    elif u < 0.32:
        t = t.replace("a", "à", 1)
    elif u < 0.36:
        t = "my " + t
    return t.lower()


by_genre_cdf = [np.cumsum(p) for p in by_genre_p]


def draw(g):
    """One popularity-weighted track of genre g (fast inverse-CDF draw)."""
    i = int(np.searchsorted(by_genre_cdf[g], rng.random() * by_genre_cdf[g][-1]))
    return int(by_genre[g][min(i, len(by_genre[g]) - 1)])


def walk(g, n):
    out = [draw(g)]
    seen = set(out)
    while len(out) < n:
        u, prev = rng.random(), out[-1]
        if u < 0.28:
            arts = by_artist[int(artist[prev])]
            c = int(arts[int(rng.random() * len(arts))])
        elif u < 0.53:
            c = int(chain_next[prev])
        elif u < 0.92:
            c = draw(g)
        else:
            c = draw(int(neigh[g]))
        if c not in seen:
            seen.add(c); out.append(c)
        elif rng.random() < 0.05:                          # avoid endless loops on tiny artists
            c = int(rng.integers(0, N_TR))
            if c not in seen:
                seen.add(c); out.append(c)
    return out


def make_playlists(n, rng_len):
    pls, titles, gs = [], [], []
    for i in range(n):
        g = int(rng.integers(0, N_GENRE))
        L = int(np.clip(rng_len(), 5, 250))
        if pls and rng.random() < 0.05:                    # near-duplicate of an earlier playlist
            j = int(rng.integers(0, len(pls)))
            base = pls[j][: int(rng.integers(5, max(6, len(pls[j]))))]
            g = gs[j]
            seq = list(base) + [t for t in walk(g, L) if t not in set(base)]
            seq = seq[:L]
        else:
            seq = walk(g, L)
        pls.append(seq); titles.append(noisy_title(g)); gs.append(g)
    return pls, titles


length = lambda: rng.lognormal(np.log(45), 0.7)
train, train_titles = make_playlists(N_PL, length)
print(f"train: {len(train):,} playlists, {sum(map(len, train)):,} interactions", flush=True)

# ---------- cache files (tid 0 = most frequent, as build_cache.py)
song = np.asarray([f"syn{t:07d}" for t in range(N_TR)])
freq = np.bincount(np.concatenate([np.asarray(p) for p in train]), minlength=N_TR)
used = np.where(freq > 0)[0]
order = used[np.lexsort((song[used], -freq[used]))]
tid_of = np.full(N_TR, -1, np.int64)
tid_of[order] = np.arange(len(order))
CACHE.mkdir(parents=True, exist_ok=True)
pq.write_table(pa.table({"tid": pa.array(np.arange(len(order)), pa.int32()), "song_id": pa.array(song[order]),
                         "freq": pa.array(freq[order], pa.int64())}), CACHE / "tracks_dict.parquet")
lens = np.asarray([len(p) for p in train])
flat = np.concatenate([np.asarray(p) for p in train])
pid = np.repeat(np.arange(N_PL), lens)
pos = np.concatenate([np.arange(1, n + 1) for n in lens])
perm = rng.permutation(len(flat))                          # the real cache is not stored in playlist order
pq.write_table(pa.table({"pid": pa.array(pid[perm], pa.int32()), "pos": pa.array(pos[perm], pa.int16()),
                         "tid": pa.array(tid_of[flat][perm], pa.int32())}), CACHE / "interactions.parquet")
n_art_pl = [len(set(artist[p].tolist())) for p in train]
n_alb_pl = [len(set(album[p].tolist())) for p in train]
favs = np.maximum(1, rng.zipf(2.0, N_PL)).astype(np.int64)
pq.write_table(pa.table({"pid": pa.array(np.arange(N_PL), pa.int64()), "playlist_id": pa.array([f"pl{i:07d}" for i in range(N_PL)]),
                         "title": pa.array(train_titles), "nb_tracks": pa.array(lens, pa.int64()),
                         "nb_distinct_artists": pa.array(n_art_pl, pa.int64()), "nb_distinct_albums": pa.array(n_alb_pl, pa.int64()),
                         "nb_favorites": pa.array(favs), "n": pa.array(lens, pa.int64())}), CACHE / "playlists.parquet")

# ---------- test input: 7,000 playlists in the official scenario mix + 128 controls
TEST_MIX = [(0, True, False, 702), (1, True, False, 682), (5, False, False, 710), (10, False, False, 722),
            (10, True, False, 3500), (25, True, True, 684)]
rows = []
for k, use_title, rand, n in TEST_MIX:
    pls, titles = make_playlists(n, lambda: max(k + 10, length()))
    for p, t in zip(pls, titles):
        p = [x for x in p if freq[x] > 0] or p
        seeds = sorted(rng.choice(len(p), k, replace=False).tolist()) if rand else list(range(k))
        rows.append((f"t{len(rows):05d}", t if use_title else None, [str(song[p[i]]) for i in seeds if i < len(p)]))
rows = [rows[i] for i in rng.permutation(len(rows))]
ti = DATA / "playlists/test-input"
ti.mkdir(parents=True, exist_ok=True)
LS = pa.list_(pa.field("element", pa.string(), nullable=False))
pq.write_table(pa.table({"playlist_id": pa.array([r[0] for r in rows]), "title": pa.array([r[1] for r in rows], pa.string()),
                         "tracks": pa.array([r[2] for r in rows], LS)}), ti / "playlists_test_input-000000000000.parquet")
ctrl_t = [[str(song[int(rng.choice(used))])] for _ in range(128)]
pq.write_table(pa.table({"playlist_id": pa.array([f"c{i:04d}" for i in range(128)]), "title": pa.array([None] * 128, pa.string()),
                         "tracks": pa.array(ctrl_t, LS)}), ti / "playlists_test_input-controls-v1.parquet")
tr = DATA / "playlists/train"
tr.mkdir(parents=True, exist_ok=True)
ctrl_tr = [[str(song[x]) for x in rng.choice(used, 3, replace=False)] for _ in range(512)]
pq.write_table(pa.table({"playlist_id": pa.array([f"k{i:04d}" for i in range(512)]), "title": pa.array([None] * 512, pa.string()),
                         "nb_distinct_albums": pa.array([3] * 512, pa.int64()), "nb_distinct_artists": pa.array([3] * 512, pa.int64()),
                         "nb_tracks": pa.array([3] * 512, pa.int64()), "nb_favorites": pa.array([1] * 512, pa.int64()),
                         "tracks": pa.array(ctrl_tr, LS)}), tr / "playlists_train-controls-v1.parquet")

# ---------- track metadata (99 % of tracks), collaborative embeddings for 60 %
cent = rng.normal(0, 1, (N_GENRE, 128))
has_meta = rng.random(N_TR) < 0.99
has_cf = (rng.random(N_TR) < 0.6) & has_meta
emb = cent[genre] + rng.normal(0, 0.8, (N_TR, 128)) + 0.5 * rng.normal(0, 1, (n_art, 128))[artist]
scale = np.abs(emb).max(1) / 127
codes = np.clip(np.round(emb / scale[:, None]), -127, 127).astype(np.int8)
m = np.where(has_meta)[0]
poprank = np.clip((np.log1p(freq[m]) / np.log1p(freq.max()) * 1e6 + rng.normal(0, 8e4, len(m))), 1, 1e6).astype(np.int64)
cf_list = pa.array([codes[t].tolist() if has_cf[t] else [] for t in m], pa.list_(pa.int8()))
(DATA / "tracks").mkdir(parents=True, exist_ok=True)
pq.write_table(pa.table({"song_id": pa.array(song[m]), "album_id": pa.array([f"al{a}" for a in album[m]]),
                         "artist_id": pa.array([f"ar{a}" for a in artist[m]]), "album_title": pa.array([f"album {a}" for a in album[m]]),
                         "artist_name": pa.array([f"artist {a}" for a in artist[m]]), "song_title": pa.array([f"song {t}" for t in m]),
                         "lyrics_id": pa.array([None] * len(m), pa.string()), "popularity_rank": pa.array(poprank),
                         "collaborative_embedding": cf_list, "lyrics_extract": pa.array([None] * len(m), pa.string()),
                         "collaborative_embedding_scale": pa.array(np.where(has_cf[m], scale[m], 0).astype(np.float32))}),
               DATA / "tracks/tracks_metadata-part-0001.parquet")
print("synthetic data written; now run dc.split, dc.build_inv, dc.build_meta", flush=True)
