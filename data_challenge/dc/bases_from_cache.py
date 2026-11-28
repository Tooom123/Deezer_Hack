"""Build base `val` and base `full` from the integer cache only (no song ids), for a remote copy of data/.

Needs cache/interactions.parquet, cache/playlists.parquet, val/heldout_pids.npy and val/ctrl_full.npz (the tids of the
512 training control playlists, exported from the laptop's base `full` with `--export-ctrl`).
  python -m dc.bases_from_cache [--export-ctrl]
"""
import sys

import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq

from dc.common import BASE, CACHE, VAL, Base, log

if "--export-ctrl" in sys.argv:                           # laptop side
    b = Base("full")
    first = int(np.where(b.pid < 0)[0][0])
    np.savez(VAL / "ctrl_full.npz", seq=np.asarray(b.seq[b.indptr[first]:]), lens=b.lens[first:], n_items=b.n_items)
    log(f"exported {b.n_rows - first} control playlists")
    sys.exit(0)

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
del pid, pos, tid, order
ctrl = np.load(VAL / "ctrl_full.npz")
n_items = int(ctrl["n_items"])
assert seq.max() < n_items


def save(mode, seq_b, lens_b, pid_b, titles_b, favs_b):
    d = BASE / mode
    d.mkdir(parents=True, exist_ok=True)
    ptr = np.zeros(len(lens_b) + 1, np.int64)
    np.cumsum(lens_b, out=ptr[1:])
    np.save(d / "seq.npy", seq_b.astype(np.int32)); np.save(d / "indptr.npy", ptr)
    np.save(d / "pid.npy", pid_b.astype(np.int32)); np.save(d / "favs.npy", favs_b.astype(np.int32))
    np.save(d / "freq.npy", np.bincount(seq_b, minlength=n_items).astype(np.int32))
    pq.write_table(pa.table({"title": pa.array(titles_b, pa.string())}), d / "titles.parquet")
    log(f"base `{mode}`: {len(lens_b):,} playlists, {len(seq_b):,} interactions")


keep = np.ones(n_pl, bool)
keep[np.load(VAL / "heldout_pids.npy")] = False
save("val", seq[np.repeat(keep, lens)], lens[keep], np.where(keep)[0], [t for t, k in zip(titles, keep) if k], favs[keep])
nc = len(ctrl["lens"])
save("full", np.concatenate([seq, ctrl["seq"]]), np.concatenate([lens, ctrl["lens"]]),
     np.concatenate([np.arange(n_pl), np.full(nc, -1)]), titles + [None] * nc, np.concatenate([favs, np.zeros(nc, np.int32)]))
