"""Re-ranker features v2 = v1 (dc.feats) + continuation, transition and artist-mass features.

Reads data/feats/v1/<set>.{X.npy,keys.npz} and writes data/feats/v2/<set>.{X.npy,keys.npz} (same rows, same keys).
Leak rules as v1: base of the set + visible tracks only.

  uv run python -m dc.feats2 [sets...]
New columns:
  pos_mean, early_share      where the candidate usually sits in base playlists (relative position, share at pos < 10)
  tr1_last, tr3_last         base playlists where the candidate comes 1 / 1..3 tracks after the last visible track
  tr3_last3                  same, summed over the last 3 visible tracks (1..3 after)
  art_mass, art_cnt          share of the query's neighbourhood score carried by the candidate's artist, and how many
  alb_mass                   candidates of the same artist are in the top 500; same for the album
  n_same_artist_last3        visible tracks among the last 3 with the candidate's artist
"""
import os
import sys

import numpy as np

from dc.common import BASE, FEATS, Base, Queries, log, mode_of
from dc.feats import FEATURES as F1
from dc.feats import meta

NEW = ["pos_mean", "early_share", "tr1_last", "tr3_last", "tr3_last3", "art_mass", "art_cnt", "alb_mass", "n_same_artist_last3"]
FEATURES = F1 + NEW
CAP = 20000          # postings scanned per visible track (deterministic: the first ones)
SRC = os.environ.get("SRC", "v1")    # v1 feature version to extend
DST = os.environ.get("DST", "v2")


def pos_stats(base):
    path = BASE / base.mode / "pos_stats.npz"
    if path.exists():
        d = np.load(path)
        return d["pos_mean"], d["early"]
    iptr, irow, ipos = base.inv()
    cnt = np.maximum(np.diff(iptr), 1)
    s_rel = np.zeros(base.n_items); s_early = np.zeros(base.n_items)
    step = 4_000_000                                      # postings per chunk, keeps the peak under ~250 MB
    for a in range(0, int(iptr[-1]), step):
        b = min(a + step, int(iptr[-1]))
        t0 = np.searchsorted(iptr, a, side="right") - 1
        t1 = np.searchsorted(iptr, b, side="left")
        bounds = np.clip(iptr[t0:t1 + 1], a, b) - a
        tid = np.repeat(np.arange(t0, t1, dtype=np.int32), np.diff(bounds))
        pos = np.asarray(ipos[a:b])
        rel = pos.astype(np.float32) / np.maximum(base.lens[np.asarray(irow[a:b])] - 1, 1).astype(np.float32)
        s_rel += np.bincount(tid, weights=rel, minlength=base.n_items)
        s_early += np.bincount(tid, weights=pos < 10, minlength=base.n_items)
    pos_mean = (s_rel / cnt).astype(np.float32)
    early = (s_early / cnt).astype(np.float32)
    pos_mean[np.diff(iptr) == 0] = np.nan
    early[np.diff(iptr) == 0] = np.nan
    np.savez(path, pos_mean=pos_mean, early=early)
    return pos_mean, early


def after_counts(base, iptr, irow, ipos, s, dmax):
    """tids that come 1..dmax tracks after track s in base playlists -> (tids, counts at d=1, counts at d<=dmax)."""
    a, b = iptr[s], min(iptr[s + 1], iptr[s] + CAP)
    if a == b:
        return None
    rows = np.asarray(irow[a:b]); pos = np.asarray(ipos[a:b]).astype(np.int64)
    start, ln = base.indptr[rows], base.lens[rows]
    out1, outd = [], []
    for d in range(1, dmax + 1):
        ok = pos + d < ln
        t = np.asarray(base.seq[start[ok] + pos[ok] + d])
        outd.append(t)
        if d == 1:
            out1 = t
    allt = np.concatenate(outd)
    u, c = np.unique(allt, return_counts=True)
    u1, c1 = np.unique(out1, return_counts=True)
    return u, c, u1, c1


def lookup(u, c, keys):
    if u is None or len(u) == 0:
        return np.zeros(len(keys), np.float32)
    j = np.clip(np.searchsorted(u, keys), 0, len(u) - 1)
    return np.where(u[j] == keys, c[j], 0).astype(np.float32)


def build(set_name):
    X1 = np.load(FEATS / SRC / f"{set_name}.X.npy", mmap_mode="r")
    k = dict(np.load(FEATS / SRC / f"{set_name}.keys.npz"))
    ptr, tid = k["ptr"], k["tid"]
    q = Queries(set_name)
    nq = len(ptr) - 1
    assert (k["qid"] == q.qid[:nq]).all()
    base = Base(mode_of(set_name))
    m = meta()
    artist, album = m["artist"], m["album"]
    pm, early = pos_stats(base)
    iptr, irow, ipos = base.inv()
    R = len(tid)
    E = np.full((R, len(NEW)), np.nan, np.float32)
    E[:, 0], E[:, 1] = pm[tid], early[tid]
    ks = X1[:, F1.index("knn_score")]
    rand_scen = 5                                         # title+25rand: visible tracks are not a prefix
    for i in range(nq):
        a, b = ptr[i], ptr[i + 1]
        if a == b:
            continue
        c = tid[a:b]
        s = q.seeds(i)
        if len(s):
            r = after_counts(base, iptr, irow, ipos, int(s[-1]), 3)
            if r is not None:
                E[a:b, 2] = lookup(r[2], r[3], c)
                E[a:b, 3] = lookup(r[0], r[1], c)
            tot = np.zeros(b - a, np.float32)
            for t in s[-3:]:
                r = after_counts(base, iptr, irow, ipos, int(t), 3)
                if r is not None:
                    tot += lookup(r[0], r[1], c)
            E[a:b, 4] = tot
            sa = artist[s[-3:]]
            E[a:b, 8] = (artist[c][:, None] == np.where(sa >= 0, sa, -2)[None, :]).sum(1)
        w = np.asarray(ks[a:b], np.float64)
        tot = max(w.sum(), 1e-12)
        for col, codes in ((5, artist[c]), (7, album[c])):
            ok = codes >= 0
            u, inv = np.unique(np.where(ok, codes, -1), return_inverse=True)
            mass = np.bincount(inv, weights=w)
            E[a:b, col] = np.where(ok, mass[inv] / tot, np.nan)
            if col == 5:
                E[a:b, 6] = np.where(ok, np.bincount(inv)[inv], np.nan)
        if i % 5000 == 0:
            log(f"[{DST}] {set_name}: {i:,}/{nq:,}")
    d = FEATS / DST
    d.mkdir(parents=True, exist_ok=True)
    out = np.lib.format.open_memmap(d / f"{set_name}.X.npy", mode="w+", dtype=np.float32, shape=(R, len(FEATURES)))
    step = 2_000_000
    for j in range(0, R, step):
        out[j:j + step, :len(F1)] = X1[j:j + step]
        out[j:j + step, len(F1):] = E[j:j + step]
    out.flush()
    np.savez(d / f"{set_name}.keys.npz", **k)
    log(f"[{DST}] {set_name}: {nq:,} queries, {R:,} rows, {len(FEATURES)} features")


if __name__ == "__main__":
    for s in sys.argv[1:]:
        build(s)
