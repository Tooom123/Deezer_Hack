"""Draw the frozen validation sets and persist the two bases. Run ONCE (refuses to overwrite without FORCE=1).

Sets (disjoint, exact test scenario mix, masked like the test):
  lock 5,000 · holdout 10,000 · dev 10,000 · rr_train 30,000   -> at least 10 hidden tracks
  dev_uniform 10,000                                           -> no filter (at least 1 hidden track)
Bases:
  data/base/val   train minus the 65,000 held-out playlists (nothing of them leaks into any statistic)
  data/base/full  all train + the 512 training controls (used to predict the test)
Run from the repo root:  uv run --project data_challenge python -m dc.split      (cwd data_challenge)
"""
import os
import sys

import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq

from dc.common import BASE, CACHE, DATA, SCEN, SCEN_ID, VAL, log

SEED = 20261128
SIZES = [("lock", 5000, 10), ("holdout", 10000, 10), ("dev", 10000, 10), ("rr_train", 30000, 10), ("dev_uniform", 10000, 0)]
TEST = DATA / "playlists/test-input/playlists_test_input-000000000000.parquet"
TEST_CTRL = DATA / "playlists/test-input/playlists_test_input-controls-v1.parquet"
TRAIN_CTRL = DATA / "playlists/train/playlists_train-controls-v1.parquet"

if (VAL / "lock.parquet").exists() and not os.environ.get("FORCE"):
    sys.exit("data/val already exists: the split is frozen (FORCE=1 to redraw, which invalidates every result)")
VAL.mkdir(parents=True, exist_ok=True)

# ---------- cache -> ordered playlists
pl = pq.read_table(CACHE / "playlists.parquet", columns=["pid", "title", "nb_favorites"]).sort_by("pid")
titles = pl["title"].to_pylist()
favs = pl["nb_favorites"].to_numpy().astype(np.int32)
n_pl = len(titles)
td = pq.read_table(CACHE / "tracks_dict.parquet", columns=["tid", "song_id"]).sort_by("tid")
song_ids = td["song_id"].combine_chunks()
n_items = len(song_ids)
it = pq.read_table(CACHE / "interactions.parquet")
pid, pos, tid = it["pid"].to_numpy(), it["pos"].to_numpy(), it["tid"].to_numpy()
del it
order = np.lexsort((pos, pid))
seq = tid[order].astype(np.int32)
lens = np.bincount(pid, minlength=n_pl).astype(np.int64)
indptr = np.zeros(n_pl + 1, np.int64)
np.cumsum(lens, out=indptr[1:])
del pid, pos, tid, order
has_title = np.asarray([bool(t and t.strip()) for t in titles])
log(f"cache: {n_pl:,} playlists, {n_items:,} tracks, {len(seq):,} interactions, {(~has_title).sum():,} without title")


def alloc(n):
    """Exact test proportions, largest remainders."""
    raw = np.asarray([s[4] for s in SCEN]) * n / 7000
    out = np.floor(raw).astype(int)
    for i in np.argsort(-(raw - out))[: n - out.sum()]:
        out[i] += 1
    return out


LIST32 = pa.list_(pa.int32())
taken = np.zeros(n_pl, bool)
for si, (set_name, n, min_hidden) in enumerate(SIZES):
    rng = np.random.default_rng([SEED, si])
    rows = []                                              # (pid, scen, title, seeds, hidden)
    for (name, k, use_title, rand, _), c in zip(SCEN, alloc(n)):
        ok = (lens >= k + min_hidden) if min_hidden else (lens > max(k, 4))
        ok &= (lens <= 250) & ~taken
        if use_title:
            ok &= has_title
        for g in rng.choice(np.where(ok)[0], c, replace=False):
            taken[g] = True
            arr = seq[indptr[g]:indptr[g + 1]]
            if rand:
                m = np.zeros(len(arr), bool)
                m[rng.choice(len(arr), k, replace=False)] = True
                seeds, hidden = arr[m], arr[~m]
            else:
                seeds, hidden = arr[:k], arr[k:]
            rows.append((int(g), SCEN_ID[name], titles[g] if use_title else None, seeds, hidden))
    rows = [rows[i] for i in rng.permutation(len(rows))]   # so that any prefix is a random sample
    qid = pa.array([r[0] for r in rows], pa.int64())
    pq.write_table(pa.table({"qid": qid, "scen": pa.array([r[1] for r in rows], pa.int8()),
                             "title": pa.array([r[2] for r in rows], pa.string()),
                             "seeds": pa.array([r[3].tolist() for r in rows], LIST32)}), VAL / f"{set_name}.parquet")
    pq.write_table(pa.table({"qid": qid, "hidden": pa.array([r[4].tolist() for r in rows], LIST32)}),
                   VAL / f"{set_name}_hidden.parquet")
    nh = np.asarray([len(r[4]) for r in rows])
    log(f"{set_name}: {len(rows):,} playlists, hidden median {np.median(nh):.0f}, mean {nh.mean():.1f}, min {nh.min()}")
np.save(VAL / "heldout_pids.npy", np.where(taken)[0])


def save_base(mode, seq_b, lens_b, pid_b, titles_b, favs_b, n_items_b):
    d = BASE / mode
    d.mkdir(parents=True, exist_ok=True)
    ptr = np.zeros(len(lens_b) + 1, np.int64)
    np.cumsum(lens_b, out=ptr[1:])
    np.save(d / "seq.npy", seq_b.astype(np.int32))
    np.save(d / "indptr.npy", ptr)
    np.save(d / "pid.npy", pid_b.astype(np.int32))
    np.save(d / "favs.npy", favs_b.astype(np.int32))
    np.save(d / "freq.npy", np.bincount(seq_b, minlength=n_items_b).astype(np.int32))
    pq.write_table(pa.table({"title": pa.array(titles_b, pa.string())}), d / "titles.parquet")
    log(f"base `{mode}`: {len(lens_b):,} playlists, {len(seq_b):,} interactions, {n_items_b:,} tids")


# ---------- base `val`: every held-out playlist leaves entirely
keep = ~taken
save_base("val", seq[np.repeat(keep, lens)], lens[keep], np.where(keep)[0],
          [t for t, k in zip(titles, keep) if k], favs[keep], n_items)

# ---------- base `full`: all train + training controls (their unseen songs get new tids at the end)
ctrl = pq.read_table(TRAIN_CTRL).to_pylist()
test_rows = pq.read_table(TEST).to_pylist()
test_ctrl = pq.read_table(TEST_CTRL).to_pylist() if TEST_CTRL.exists() else []
known = set()
extra = []
flat = pa.array([s for r in ctrl for s in r["tracks"]], song_ids.type)
idx = pc.fill_null(pc.index_in(flat, value_set=song_ids), -1).to_numpy()
for s, i in zip(flat.to_pylist(), idx):
    if i < 0 and s not in known:
        known.add(s); extra.append(s)
log(f"training controls: {len(ctrl)} playlists, {len(flat)} tracks, {len(extra)} songs unseen in the train dictionary")
all_ids = pa.concat_arrays([song_ids, pa.array(extra, song_ids.type)]) if extra else song_ids
extra_tid = {s: n_items + i for i, s in enumerate(extra)}
ctrl_seq = [int(i) if i >= 0 else extra_tid[s] for s, i in zip(flat.to_pylist(), idx)]
ctrl_lens = [len(r["tracks"]) for r in ctrl]
save_base("full", np.concatenate([seq, np.asarray(ctrl_seq, np.int32)]), np.concatenate([lens, ctrl_lens]),
          np.concatenate([np.arange(n_pl), np.full(len(ctrl), -1)]),
          titles + [r.get("title") or None for r in ctrl], np.concatenate([favs, np.zeros(len(ctrl), np.int32)]),
          len(all_ids))
pq.write_table(pa.table({"tid": pa.array(np.arange(len(all_ids), dtype=np.int32)), "song_id": all_ids}),
               BASE / "full" / "song_ids.parquet")

# ---------- test queries (official test + its 128 controls), seeds = visible tracks known in base `full`
KIND = {(True, 0): "title_only", (True, 1): "title+1", (False, 5): "5_notitle", (False, 10): "10_notitle",
        (True, 10): "title+10", (True, 25): "title+25rand", (False, 1): "control"}
rows = test_rows + test_ctrl
flat = pa.array([s for r in rows for s in (r["tracks"] or [])], song_ids.type)
fidx = pc.fill_null(pc.index_in(flat, value_set=all_ids), -1).to_numpy()
out, o, n_unknown = [], 0, 0
for i, r in enumerate(rows):
    k = len(r["tracks"] or [])
    ht = bool((r.get("title") or "").strip())
    ids = fidx[o:o + k]; o += k
    n_unknown += int((ids < 0).sum())
    out.append((i, SCEN_ID[KIND[(ht, k)]], r["title"] if ht else None, ids[ids >= 0].astype(np.int32).tolist(), r["playlist_id"], k))
pq.write_table(pa.table({"qid": pa.array([r[0] for r in out], pa.int64()), "scen": pa.array([r[1] for r in out], pa.int8()),
                         "title": pa.array([r[2] for r in out], pa.string()), "seeds": pa.array([r[3] for r in out], LIST32),
                         "playlist_id": pa.array([r[4] for r in out], pa.string()),
                         "n_seeds_raw": pa.array([r[5] for r in out], pa.int16())}), VAL / "test.parquet")
log(f"test: {len(test_rows)} playlists + {len(test_ctrl)} controls, {n_unknown} visible tracks unknown in base `full`")
