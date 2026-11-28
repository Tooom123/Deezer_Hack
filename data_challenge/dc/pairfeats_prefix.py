"""Pair features for the re-ranker: how a candidate lines up with the base playlists that overlap the visible tracks.

  alignment_features(base, queries, ptr, tid, config=None, procs=1, out=None) -> {feature name: float32 column aligned with tid}

`ptr`, `tid`: candidates of the first len(ptr)-1 queries of `queries` (the layout of dc.feats keys / load_cands).
Same matching as dc.gen_prefix (same row weights, same top-K rows, same per-scenario config), so `pf_score` is the
`prefix` generator score of ANY candidate, also the ones outside its top 1,000. "Last matched" = the position, in a
base playlist, of its furthest visible track; for `title+25rand` (no order) the distance features carry little.
Leak rules: base of the set + visible tracks only. Queries without visible track: NaN everywhere.

  pf_score        sum over the top-K overlapping rows of row weight x position weight (the generator score)
  pf_next_w/_n    weight / number of rows where the candidate comes right after the last matched visible track
  pf_after_w      weight of the rows where it comes anywhere after the last matched track
  pf_before_w     weight of the rows where it comes before it
  pf_min_dist     smallest distance after the last matched track (NaN: never after)
  pf_mean_dist    weight-averaged distance after the last matched track (NaN: never after)
  pf_n_rows       top-K overlapping rows that contain the candidate
  pf_n_half       ... among them, rows that contain at least half of the visible tracks
  pf_best_share   largest share of the visible tracks matched by a row that contains the candidate
  pf_best_w       largest weight of a row that contains the candidate
  pf_bi1/_bi3     rows where the last TWO visible tracks are adjacent, in order, and the candidate follows at +1 / +1..3
  pf_tri3         same with the last THREE visible tracks (NaN for `title+25rand` and when too few visible tracks)
  pf_q_best_share query level: largest share of the visible tracks found in one base row
  pf_q_n_half     query level: base rows that contain at least half of the visible tracks
  pf_rank/_rel    rank (0 = best) and score / best score of pf_score among the candidates given for the query
  pf_after_rank/_rel   same for pf_after_w (these four depend on the candidate list: same list at train and test time)

  DC_SAMPLE=20 uv run python -m dc.pairfeats_prefix [dev] [--cands knn_ref] [--n 500]
      self-test on `dev`: feature summary and AUC (hit vs miss) of every feature on the candidates of a generator.
"""
import argparse
import multiprocessing as mp
import os

import numpy as np
from numba import njit

from dc.common import SCEN_NAMES, log
from dc.gen_prefix import CONFIG, WMAX, _match, _weights

FEATURES = ["pf_score", "pf_next_w", "pf_next_n", "pf_after_w", "pf_before_w", "pf_min_dist", "pf_mean_dist",
            "pf_n_rows", "pf_n_half", "pf_best_share", "pf_best_w", "pf_bi1", "pf_bi3", "pf_tri3",
            "pf_q_best_share", "pf_q_n_half", "pf_rank", "pf_rel", "pf_after_rank", "pf_after_rel"]
(SCORE, NEXT_W, NEXT_N, AFTER_W, BEFORE_W, MIN_DIST, MEAN_DIST, N_ROWS, N_HALF, BEST_SHARE, BEST_W, BI1, BI3, TRI3,
 Q_BEST, Q_HALF, RANK, REL, AFTER_RANK, AFTER_REL) = range(len(FEATURES))
NGRAM_CAP = 20000


@njit(cache=True, nogil=True)
def _pair(nr, rtouched, wsum, cnt, nord, ali, last, wtot, n, alpha, bo, bp, minm, K, rownorm, seq, indptr, decf, back,
          seeds, iptr, irow, ipos, ordered, slot, cand, out):
    m = len(cand)
    sims = np.empty(nr, np.float32)
    cnts = np.empty(nr, np.int16)
    mx = _weights(nr, rtouched, wsum, cnt, nord, ali, wtot, n, alpha, bo, bp, minm, rownorm, sims, cnts)
    qbest = 0
    qhalf = 0
    for x in range(nr):
        if cnts[x] > qbest:
            qbest = cnts[x]
        if 2 * cnts[x] >= n:
            qhalf += 1
    for k in range(m):
        out[k, MIN_DIST] = np.inf
        out[k, Q_BEST] = qbest / n
        out[k, Q_HALF] = qhalf
        slot[cand[k]] = k + 1
    if mx > 0.0:
        thr = 0.0
        if nr > K:
            thr = np.partition(sims, nr - K)[nr - K]
        seen = np.full(m, -1, np.int32)
        wf = len(decf) - 1
        for x in range(nr):
            wr = sims[x]
            if wr < thr or wr <= 0.0:
                continue
            r = rtouched[x]
            lo = indptr[r]
            L = indptr[r + 1] - lo
            p = np.int64(last[r])
            share = cnts[x] / n
            for q in range(L):
                if q == p:
                    continue
                k = slot[seq[lo + q]] - 1
                if k < 0:
                    continue
                if q > p:
                    d = q - p
                    out[k, SCORE] += wr * decf[min(d, wf)]
                    out[k, AFTER_W] += wr
                    out[k, MEAN_DIST] += wr * d
                    if d == 1:
                        out[k, NEXT_W] += wr
                        out[k, NEXT_N] += 1.0
                    if d < out[k, MIN_DIST]:
                        out[k, MIN_DIST] = d
                else:
                    out[k, SCORE] += wr * back
                    out[k, BEFORE_W] += wr
                if seen[k] != x:
                    seen[k] = x
                    out[k, N_ROWS] += 1.0
                    if 2 * cnts[x] >= n:
                        out[k, N_HALF] += 1.0
                    if share > out[k, BEST_SHARE]:
                        out[k, BEST_SHARE] = share
                    if wr > out[k, BEST_W]:
                        out[k, BEST_W] = wr
    n_items = len(iptr) - 1
    if ordered and n >= 2 and 0 <= seeds[n - 1] < n_items:
        s2 = seeds[n - 1]
        s1 = seeds[n - 2]
        s0 = seeds[n - 3] if n >= 3 else -1
        a = iptr[s2]
        tot = iptr[s2 + 1] - a
        mm = min(tot, NGRAM_CAP)
        for j in range(mm):
            i = a + (j * tot) // mm
            p = np.int64(ipos[i])
            if p < 1:
                continue
            lo = indptr[irow[i]]
            L = indptr[irow[i] + 1] - lo
            if seq[lo + p - 1] != s1:
                continue
            tri = n >= 3 and p >= 2 and seq[lo + p - 2] == s0
            for d in range(1, 4):
                if p + d >= L:
                    break
                k = slot[seq[lo + p + d]] - 1
                if k < 0:
                    continue
                out[k, BI3] += 1.0
                if d == 1:
                    out[k, BI1] += 1.0
                if tri:
                    out[k, TRI3] += 1.0
    for k in range(m):
        slot[cand[k]] = 0
        if out[k, AFTER_W] > 0.0:
            out[k, MEAN_DIST] /= out[k, AFTER_W]
        else:
            out[k, MEAN_DIST] = np.nan
            out[k, MIN_DIST] = np.nan
        if not ordered or n < 2:
            out[k, BI1] = np.nan
            out[k, BI3] = np.nan
        if not ordered or n < 3:
            out[k, TRI3] = np.nan


_ST = {}


def _setup(base, queries, ptr, tid, config):
    seq, indptr = np.asarray(base.seq), base.indptr
    iptr, irow, ipos = base.inv()
    freq = base.freq.astype(np.float64)
    lens = np.maximum(base.lens, 1).astype(np.float64)
    cfgs, seedw, rownorm = {}, {}, {}
    for i, name in enumerate(SCEN_NAMES):
        c = dict(config[name])
        c["decf"] = np.concatenate([[0.0], np.arange(1, WMAX + 1, dtype=np.float64) ** -c["pd"]]).astype(np.float32)
        c["ordered"] = name != "title+25rand"
        cfgs[i] = c
        if c["rho"] not in seedw:
            seedw[c["rho"]] = (1.0 / (np.maximum(freq - 1.0, 0.0) ** c["rho"] + 1.0)).astype(np.float32)
        if c["a"] not in rownorm:
            rownorm[c["a"]] = (lens ** -c["a"]).astype(np.float32)
    _ST.clear()
    _ST.update(base=base, q=queries, ptr=np.asarray(ptr), tid=np.asarray(tid), seq=seq, indptr=indptr, iptr=iptr,
               irow=np.asarray(irow), ipos=np.asarray(ipos), cfgs=cfgs, seedw=seedw, rownorm=rownorm)


def _range(bounds):
    lo, hi = bounds
    S = _ST
    base, q, ptr, tid = S["base"], S["q"], S["ptr"], S["tid"]
    n_items, n_rows = base.n_items, base.n_rows
    slot = np.zeros(n_items, np.int32)
    wsum, ali = np.zeros(n_rows, np.float32), np.zeros(n_rows, np.float32)
    cnt, nord, last, prev = (np.zeros(n_rows, np.int16) for _ in range(4))
    rtouched = np.empty(n_rows, np.int32)
    out = np.zeros((ptr[hi] - ptr[lo], len(FEATURES)), np.float32)
    for i in range(lo, hi):
        a, b = ptr[i] - ptr[lo], ptr[i + 1] - ptr[lo]
        if a == b:
            continue
        seeds = np.ascontiguousarray(q.seeds(i), np.int32)
        c = S["cfgs"][int(q.scen[i])]
        known = (seeds >= 0) & (seeds < n_items)
        sw = np.where(known, S["seedw"][c["rho"]][np.clip(seeds, 0, n_items - 1)], 0.0).astype(np.float32)
        wtot = float(sw.sum())
        if len(seeds) == 0 or wtot <= 0.0:
            out[a:b] = np.nan
            continue
        nr = _match(seeds, sw, S["iptr"], S["irow"], S["ipos"], c["cap"], wsum, cnt, nord, ali, last, prev, rtouched)
        _pair(nr, rtouched, wsum, cnt, nord, ali, last, np.float32(wtot), len(seeds), np.float32(c["alpha"]),
              np.float32(c["bo"]), np.float32(c["bp"]), c["minm"], c["K"], S["rownorm"][c["a"]], S["seq"], S["indptr"],
              c["decf"], np.float32(c["back"]), seeds, S["iptr"], S["irow"], S["ipos"], c["ordered"], slot,
              np.ascontiguousarray(tid[ptr[lo] + a:ptr[lo] + b], np.int32), out[a:b])
        t = tid[ptr[lo] + a:ptr[lo] + b]
        for src, rk, rel in ((SCORE, RANK, REL), (AFTER_W, AFTER_RANK, AFTER_REL)):
            v = out[a:b, src]
            out[a:b, rk][np.lexsort((t, -v))] = np.arange(b - a)
            out[a:b, rel] = v / max(float(v.max()), 1e-12)
    return out


def alignment_features(base, queries, ptr, tid, config=None, procs=1, out=None):
    """Features of every (query, candidate) row; candidates of query i are tid[ptr[i]:ptr[i+1]] (no duplicate inside a query).

    Returns {name: column view}. `out` (optional): a float32 [len(tid), len(FEATURES)] array or memmap to fill in place
    (e.g. a slice of the feature matrix on disk); otherwise one array of that shape is allocated (64 bytes per row).
    Memory: about 60 MB of scratch per process plus the shared memmaps of the base.
    """
    nq = len(ptr) - 1
    ptr = np.asarray(ptr)
    _setup(base, queries, ptr, tid, config or CONFIG)
    ok = np.flatnonzero((np.diff(ptr) > 0) & (queries.n_seeds()[:nq] > 0))
    if len(ok):
        _range((int(ok[0]), int(ok[0]) + 1))               # compile the kernels before any fork
    X = out if out is not None else np.empty((len(tid), len(FEATURES)), np.float32)
    assert X.shape == (len(tid), len(FEATURES))
    step = 500
    ranges = [(i, min(i + step, nq)) for i in range(0, nq, step)]
    if procs > 1 and len(ranges) > 1:
        with mp.get_context("fork").Pool(procs) as pool:
            for (lo, hi), part in zip(ranges, pool.imap(_range, ranges, chunksize=1)):
                X[ptr[lo]:ptr[hi]] = part
    else:
        for lo, hi in ranges:
            X[ptr[lo]:ptr[hi]] = _range((lo, hi))
    _ST.clear()
    return {name: X[:, j] for j, name in enumerate(FEATURES)}


if __name__ == "__main__":
    import time

    from sklearn.metrics import roc_auc_score

    from dc.common import Base, Queries, hits_of, load_cands, load_hidden, mode_of

    ap = argparse.ArgumentParser()
    ap.add_argument("set", nargs="?", default="dev")
    ap.add_argument("--cands", default="knn_ref")
    ap.add_argument("--n", type=int, default=500)
    ap.add_argument("--procs", type=int, default=int(os.environ.get("DC_PROCS", "2")))
    a = ap.parse_args()
    if a.set != "dev":
        raise SystemExit("the self-test reads hidden tracks: `dev` only")
    q = Queries(a.set)
    ptr, tid, _ = load_cands(a.cands, q, n=a.n)
    t0 = time.time()
    feats = alignment_features(Base(mode_of(a.set)), q, ptr, tid, procs=a.procs)
    dt = time.time() - t0
    log(f"[pairfeats_prefix] {q.n:,} queries, {len(tid):,} rows in {dt:.1f}s ({1000 * dt / max(q.n, 1):.1f} ms/query, {a.procs} procs)")
    hit, r, _ = hits_of(ptr, tid, *load_hidden(q))
    seeded = q.n_seeds()[r] > 0
    print(f"  {'feature':16s} {'nan %':>6s} {'mean hit':>10s} {'mean miss':>10s} {'AUC':>6s}   (rows of queries with visible tracks; hit rate {hit[seeded].mean():.4f})")
    for name, v in feats.items():
        v, h = v[seeded], hit[seeded]
        ok = ~np.isnan(v)
        auc = roc_auc_score(h[ok], v[ok]) if ok.any() and 0 < h[ok].sum() < ok.sum() else float("nan")
        print(f"  {name:16s} {100 * (1 - ok.mean()):6.1f} {v[ok & h].mean():10.4f} {v[ok & ~h].mean():10.4f} {auc:6.3f}")
