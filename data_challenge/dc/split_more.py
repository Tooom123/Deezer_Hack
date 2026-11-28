"""Enlarge rr_train (for big-RAM machines): draw EXTRA more playlists with the same scenario mix and masking, disjoint
from every existing set, append them to data/val/rr_train*.parquet and rebuild base `val` without them.

dev, dev_uniform, holdout, lock and test are untouched (same playlists); base `val` shrinks, so every candidate file
must be regenerated afterwards. Only meant for a fresh copy of data/ (Modal): never run it on the laptop tree.
  EXTRA=70000 uv run python -m dc.split_more
"""
import os

import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq

from dc.common import BASE, CACHE, SCEN, SCEN_ID, VAL, log

EXTRA = int(os.environ.get("EXTRA", 70000))
pl = pq.read_table(CACHE / "playlists.parquet", columns=["pid", "title", "nb_favorites"]).sort_by("pid")
titles = pl["title"].to_pylist()
favs = pl["nb_favorites"].to_numpy().astype(np.int32)
n_pl = len(titles)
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
taken = np.zeros(n_pl, bool)
taken[np.load(VAL / "heldout_pids.npy")] = True
log(f"already held out: {taken.sum():,}")

raw = np.asarray([s[4] for s in SCEN]) * EXTRA / 7000
cnt = np.floor(raw).astype(int)
for i in np.argsort(-(raw - cnt))[: EXTRA - cnt.sum()]:
    cnt[i] += 1
rng = np.random.default_rng([20261128, 5])
rows = []
for (name, k, use_title, rand, _), c in zip(SCEN, cnt):
    ok = (lens >= k + 10) & (lens <= 250) & ~taken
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
        rows.append((int(g), SCEN_ID[name], titles[g] if use_title else None, seeds.tolist(), hidden.tolist()))
rows = [rows[i] for i in rng.permutation(len(rows))]
L32 = pa.list_(pa.int32())
old_q, old_h = pq.read_table(VAL / "rr_train.parquet"), pq.read_table(VAL / "rr_train_hidden.parquet")
qid = pa.array([r[0] for r in rows], pa.int64())
new_q = pa.table({"qid": qid, "scen": pa.array([r[1] for r in rows], pa.int8()),
                  "title": pa.array([r[2] for r in rows], pa.string()), "seeds": pa.array([r[3] for r in rows], L32)})
new_h = pa.table({"qid": qid, "hidden": pa.array([r[4] for r in rows], L32)})
# new playlists first, the original 30,000 last: dc.rerank early-stops on the LAST queries, i.e. the same as before
pq.write_table(pa.concat_tables([new_q, old_q.cast(new_q.schema)]), VAL / "rr_train.parquet")
pq.write_table(pa.concat_tables([new_h, old_h.cast(new_h.schema)]), VAL / "rr_train_hidden.parquet")
np.save(VAL / "heldout_pids.npy", np.where(taken)[0])

keep = ~taken
d = BASE / "val"
seq_b, lens_b = seq[np.repeat(keep, lens)], lens[keep]
ptr = np.zeros(len(lens_b) + 1, np.int64)
np.cumsum(lens_b, out=ptr[1:])
np.save(d / "seq.npy", seq_b)
np.save(d / "indptr.npy", ptr)
np.save(d / "pid.npy", np.where(keep)[0].astype(np.int32))
np.save(d / "favs.npy", favs[keep])
np.save(d / "freq.npy", np.bincount(seq_b, minlength=int(np.load(d / "freq.npy").shape[0])).astype(np.int32))
pq.write_table(pa.table({"title": pa.array([t for t, k in zip(titles, keep) if k], pa.string())}), d / "titles.parquet")
for f in ("pos_stats.npz",):
    (d / f).unlink(missing_ok=True)
log(f"rr_train: {len(rows) + len(old_q):,} playlists; base `val`: {len(lens_b):,} playlists (rebuild inv, cands, feats)")
