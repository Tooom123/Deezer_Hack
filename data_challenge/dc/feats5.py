"""Re-ranker features v5 = v4 + near-duplicate neighbours, normalised transitions, cosine with each of the last 3
visible tracks. Same leak rules: base of the set + visible tracks only.

  uv run python -m dc.feats5 [sets...]        env: DC_PROCS (5)
Near-duplicates: base playlists sharing many visible tracks with the query ("strong" rows: at least max(2, n/2)
of the n visible tracks; any row when n = 1), the 300 best by (overlap desc, position of last common track asc).
  dup_n, dup_w       strong rows containing the candidate (count; weighted by overlap share)
  dup_after          strong rows where the candidate comes after the last common track
  dup_dist_best      how far after the last common track the candidate sits in the best row (nan if absent/before)
  q_max_overlap, q_n_strong    query level: best overlap share, number of strong rows
  tr1_last_n, tr1_prev, tr1_prev_n   transitions last / second-to-last visible -> candidate, raw and / freq(visible)
  cos_l1, cos_l2, cos_l3       cosine with the last, 2nd-to-last, 3rd-to-last visible track
"""
import multiprocessing as mp
import os
import sys

import numpy as np

from dc.common import FEATS, Base, Queries, log, mode_of
from dc.feats import meta, unit
from dc.feats3 import features_of

NEW = ["dup_n", "dup_w", "dup_after", "dup_dist_best", "q_max_overlap", "q_n_strong", "tr1_last_n", "tr1_prev",
       "tr1_prev_n", "cos_l1", "cos_l2", "cos_l3"]
FEATURES = features_of("v4") + NEW
CAP, TOP = 20000, 300
G = {}


def next_counts(s, keys):
    """How many base playlists have each key track right after track s."""
    base, iptr, irow, ipos = G["base"], *G["inv"]
    a, b = iptr[s], min(iptr[s + 1], iptr[s] + CAP)
    if a == b:
        return np.zeros(len(keys), np.float32)
    rows = np.asarray(irow[a:b]); pos = np.asarray(ipos[a:b]).astype(np.int64)
    ok = pos + 1 < base.lens[rows]
    u, c = np.unique(np.asarray(base.seq[base.indptr[rows[ok]] + pos[ok] + 1]), return_counts=True)
    if len(u) == 0:
        return np.zeros(len(keys), np.float32)
    j = np.clip(np.searchsorted(u, keys), 0, len(u) - 1)
    return np.where(u[j] == keys, c[j], 0).astype(np.float32)


def one(i):
    q, ptr, tid, base = G["q"], G["ptr"], G["tid"], G["base"]
    iptr, irow, ipos = G["inv"]
    cf, cf_norm = G["cf"], G["cf_norm"]
    a, b = ptr[i], ptr[i + 1]
    out = np.full((b - a, len(NEW)), np.nan, np.float32)
    s = q.seeds(i)
    n = len(s)
    if a == b or n == 0:
        return out
    c = tid[a:b]
    co = np.argsort(c); cs = c[co]
    # ---- near-duplicate rows
    rr, pp = [], []
    for t in s:
        x, y = iptr[t], min(iptr[t + 1], iptr[t] + CAP)
        rr.append(np.asarray(irow[x:y])); pp.append(np.asarray(ipos[x:y]))
    rows, pos = np.concatenate(rr), np.concatenate(pp).astype(np.int64)
    out[:, 0:3] = 0
    out[:, 4:6] = 0
    if len(rows):
        u, inv, cnt = np.unique(rows, return_inverse=True, return_counts=True)
        last = np.zeros(len(u), np.int64)
        np.maximum.at(last, inv, pos)
        strong = np.where(cnt >= (max(2, (n + 1) // 2) if n >= 2 else 1))[0]
        out[:, 4] = cnt.max() / n
        out[:, 5] = len(strong)
        if len(strong):
            sel = strong[np.lexsort((last[strong], -cnt[strong]))[:TOP]]
            r, w, la = u[sel], cnt[sel] / n, last[sel]
            ln = base.lens[r]
            rid = np.repeat(np.arange(len(r)), ln)
            off = np.arange(ln.sum()) - np.repeat(np.cumsum(ln) - ln, ln)
            tr = np.asarray(base.seq[np.repeat(base.indptr[r], ln) + off])
            j = np.clip(np.searchsorted(cs, tr), 0, len(cs) - 1)
            hit = cs[j] == tr
            ci, rid, off = co[j[hit]], rid[hit], off[hit]
            after = off > la[rid]
            out[:, 0] = np.bincount(ci, minlength=b - a)
            out[:, 1] = np.bincount(ci, weights=w[rid], minlength=b - a)
            out[:, 2] = np.bincount(ci, weights=after, minlength=b - a)
            best = (rid == 0) & after
            out[ci[best], 3] = (off[best] - la[0])
    # ---- transitions
    f = np.maximum(base.freq[s[-1]], 1)
    out[:, 6] = next_counts(int(s[-1]), c) / f
    if n >= 2:
        t = next_counts(int(s[-2]), c)
        out[:, 7] = t
        out[:, 8] = t / np.maximum(base.freq[s[-2]], 1)
    # ---- cosine with each of the last 3 visible tracks
    cn = cf_norm[c]
    cok = np.where(cn > 0)[0]
    if len(cok):
        o2 = np.argsort(c[cok])
        Ec = np.empty((len(cok), 128), np.float32)
        Ec[o2] = unit(cf[c[cok][o2]], cn[cok][o2])
        for k in range(min(3, n)):
            t = s[-1 - k]
            if cf_norm[t] > 0:
                out[cok, 9 + k] = Ec @ unit(cf[t:t + 1], cf_norm[t:t + 1])[0]
    return out


def chunk(lo_hi):
    return np.concatenate([one(i) for i in range(*lo_hi)])


def build(set_name):
    X4 = np.load(FEATS / "v4" / f"{set_name}.X.npy", mmap_mode="r")
    k = dict(np.load(FEATS / "v4" / f"{set_name}.keys.npz"))
    q = Queries(set_name)
    base = Base(mode_of(set_name))
    m = meta()
    G.update(q=q, ptr=k["ptr"], tid=k["tid"], base=base, inv=base.inv(), cf=m["cf"], cf_norm=m["cf_norm"])
    nq = len(k["ptr"]) - 1
    step = 250
    with mp.get_context("fork").Pool(int(os.environ.get("DC_PROCS", 5))) as pool:
        parts = pool.map(chunk, [(i, min(i + step, nq)) for i in range(0, nq, step)], chunksize=1)
    E = np.concatenate(parts)
    d = FEATS / "v5"
    d.mkdir(parents=True, exist_ok=True)
    R, n4 = len(E), X4.shape[1]
    out = np.lib.format.open_memmap(d / f"{set_name}.X.npy", mode="w+", dtype=np.float32, shape=(R, len(FEATURES)))
    for j in range(0, R, 2_000_000):
        out[j:j + 2_000_000, :n4] = X4[j:j + 2_000_000]
        out[j:j + 2_000_000, n4:] = E[j:j + 2_000_000]
    out.flush()
    np.savez(d / f"{set_name}.keys.npz", **k)
    log(f"[v5] {set_name}: {nq:,} queries, {R:,} rows, {len(FEATURES)} features")


if __name__ == "__main__":
    for s in sys.argv[1:]:
        build(s)
