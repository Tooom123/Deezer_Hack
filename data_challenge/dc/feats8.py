"""Re-ranker features v8 = v6 + track-to-track co-occurrence of the candidate with the visible tracks.

For every visible track s (postings capped at CAP base playlists, deterministic), co(s, c) = base playlists that
contain both; cosine-like normalisation co / sqrt(n_s * f_c) where n_s = playlists scanned for s.
  ii_sum, ii_max, ii_mean   over the visible tracks
  ii_last, ii_last3         for the last visible track / mean over the last 3
  ii_nz                     share of visible tracks that co-occur at least once with the candidate
  ii_w5                     same sum but only counting co-occurrences within 5 positions of the visible track

  uv run python -m dc.feats8 [sets...]        env: DC_PROCS (5)
"""
import multiprocessing as mp
import os
import sys

import numba as nb
import numpy as np

from dc.common import FEATS, Base, Queries, log, mode_of
from dc.feats6 import FEATURES as F6

NEW = ["ii_sum", "ii_max", "ii_mean", "ii_last", "ii_last3", "ii_nz", "ii_w5"]
FEATURES = F6 + NEW
CAP = 3000
G = {}


@nb.njit(cache=True)
def pair(seeds, cand, seq, indptr, iptr, irow, ipos, freq, cap, slot, out):
    """slot: scratch array over tids (-1 everywhere on entry and on exit)."""
    n, m = len(seeds), len(cand)
    for j in range(m):
        slot[cand[j]] = j
    co = np.zeros(m, np.float64)
    near = np.zeros(m, np.float64)
    for k in range(n):
        s = seeds[k]
        a, b = iptr[s], iptr[s + 1]
        step = max(1, (b - a) // cap)
        co[:] = 0.0
        near[:] = 0.0
        ns = 0
        p = a
        while p < b:
            r, ps = irow[p], ipos[p]
            x, y = indptr[r], indptr[r + 1]
            for z in range(x, y):
                j = slot[seq[z]]
                if j >= 0:
                    co[j] += 1.0
                    if abs((z - x) - ps) <= 5:
                        near[j] += 1.0
            ns += 1
            p += step
        if ns == 0:
            continue
        for j in range(m):
            if co[j] > 0:
                v = co[j] / np.sqrt(ns * max(freq[cand[j]], 1.0))
                out[j, 0] += v
                if v > out[j, 1]:
                    out[j, 1] = v
                out[j, 5] += 1.0
                out[j, 6] += near[j] / np.sqrt(ns * max(freq[cand[j]], 1.0))
                if k == n - 1:
                    out[j, 3] = v
                if k >= n - 3:
                    out[j, 4] += v
    for j in range(m):
        out[j, 2] = out[j, 0] / n
        out[j, 4] /= min(n, 3)
        out[j, 5] /= n
        slot[cand[j]] = -1


def chunk(lo_hi):
    q, ptr, tid, base = G["q"], G["ptr"], G["tid"], G["base"]
    iptr, irow, ipos = G["inv"]
    if "slot" not in G:
        G["slot"] = np.full(base.n_items, -1, np.int32)
        G["seq"] = np.asarray(base.seq)
        G["irow"], G["ipos"] = np.asarray(irow), np.asarray(ipos)
        G["freq"] = base.freq.astype(np.float64)
    lo, hi = lo_hi
    out = np.zeros((ptr[hi] - ptr[lo], len(NEW)), np.float32)
    for i in range(lo, hi):
        s = q.seeds(i)
        a, b = ptr[i], ptr[i + 1]
        if len(s) == 0 or a == b:
            out[a - ptr[lo]:b - ptr[lo]] = np.nan
            continue
        o = np.zeros((b - a, len(NEW)), np.float64)
        pair(s, tid[a:b], G["seq"], base.indptr, iptr, G["irow"], G["ipos"], G["freq"], CAP, G["slot"], o)
        out[a - ptr[lo]:b - ptr[lo]] = o
    return out


def build(set_name):
    X6 = np.load(FEATS / "v6" / f"{set_name}.X.npy", mmap_mode="r")
    k = dict(np.load(FEATS / "v6" / f"{set_name}.keys.npz"))
    q = Queries(set_name)
    base = Base(mode_of(set_name))
    for key in ("slot", "seq", "irow", "ipos", "freq"):
        G.pop(key, None)
    G.update(q=q, ptr=k["ptr"], tid=k["tid"], base=base, inv=base.inv())
    nq = len(k["ptr"]) - 1
    lim = int(os.environ.get("MAX_Q8", 0)) or nq
    step = 200
    with mp.get_context("fork").Pool(int(os.environ.get("DC_PROCS", 5))) as pool:
        parts = pool.map(chunk, [(i, min(i + step, lim)) for i in range(0, lim, step)], chunksize=1)
    E = np.concatenate(parts)
    if lim < nq:                                           # timing / sanity run only
        y = k["label"][:len(E)]
        for j, n in enumerate(NEW):
            c = E[:, j]; ok = ~np.isnan(c)
            log(f"{n:9s} pos {c[ok & (y == 1)].mean():.5f}  neg {c[ok & (y == 0)].mean():.5f}")
        return
    d = FEATS / "v8"
    d.mkdir(parents=True, exist_ok=True)
    R, n6 = X6.shape
    out = np.lib.format.open_memmap(d / f"{set_name}.X.npy", mode="w+", dtype=np.float32, shape=(R, len(FEATURES)))
    for j in range(0, R, 2_000_000):
        out[j:j + 2_000_000, :n6] = X6[j:j + 2_000_000]
        out[j:j + 2_000_000, n6:] = E[j:j + 2_000_000]
    out.flush()
    np.savez(d / f"{set_name}.keys.npz", **k)
    log(f"[v8] {set_name}: {nq:,} queries, {R:,} rows, {len(FEATURES)} features")


if __name__ == "__main__":
    for s in sys.argv[1:]:
        build(s)
