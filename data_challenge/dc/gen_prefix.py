"""Generator: prefix / superset matching over the inverted index.

Phase 1 (match): walk the postings of every visible track (query order) and accumulate, per base playlist r:
    wsum  = sum of the IDF-like weights of the visible tracks it contains      (overlap)
    cnt   = how many it contains
    nord  = how many of them sit after the previously matched visible track    (same order)
    ali   = sum of 1/(1+|position in r - position in the query|)               (same place: identical prefix -> n)
    last  = position in r of its last matched track (max position)
Phase 2 (score): row weight
    (wsum / total)^alpha * len^-a * (1 + bo * nord/(n-1)) * (1 + bp * ali/n)       (rows with cnt < minm are dropped)
keep the K heaviest rows, and every track of such a row receives
    weight * 1/d^pd  when it sits d places after `last`,   weight * back  when it sits before.
Scores are NOT rescaled per query: an identical prefix of 10 tracks gives its followers a weight near (1+bo)(1+bp),
a 3-in-10 overlap about 0.3^alpha, so the absolute score says how strong the match was.

`title+25rand` (visible tracks = random draw, no order): bo = bp = 0, pd = 0, back = 1 -> pure superset matching.
Default back = 0 for the ordered scenarios (followers only): weaker alone than back = 0.3 but it adds more to the
neighbourhood (dev, 2,000 queries: ceiling of knn_ref@500 + prefix@500 +0.021 against +0.018).
Grid worth a full-size sweep: back in {0, 0.1, 0.3}, pd in {0.5, 1}, alpha in {2, 4}
  (e.g. --set back=0.3 --set title+25rand.back=1 ; a global `k=v` also hits title+25rand, so restore it after).
No track x track matrix, no base.M(): base.seq / base.indptr / base.inv() (memmaps) + per-worker scratch
(two arrays over the tids, six small ones over the base rows: about 90 MB per worker).

  uv run python -m dc.gen_prefix [sets...] [--name prefix] [--procs 6] [--set alpha=4 --set title+1.K=5000 ...]
      -> data/cands/<name>/<set>.parquet        (DC_PROCS overrides the default number of processes)
"""
import argparse
import os
import time

import numpy as np
from numba import njit

from dc.common import SCEN, SCEN_NAMES, TOPN, log, run_generator

EMPTY = (np.zeros(0, np.int32), np.zeros(0, np.float32))

PREFIX = dict(alpha=4.0, rho=0.4, a=0.25, bo=1.0, bp=1.0, K=2000, pd=0.5, back=0.0, cap=100000, minm=1)
RANDOM = dict(PREFIX, bo=0.0, bp=0.0, pd=0.0, back=1.0)
CONFIG = {name: dict(RANDOM if rand else PREFIX) for name, _, _, rand, _ in SCEN}
CONFIG["control"] = dict(PREFIX)
WMAX = 300                                                 # decay table length (playlists are at most ~250 long)


@njit(cache=True, nogil=True)
def _match(seeds, sw, iptr, irow, ipos, cap, wsum, cnt, nord, ali, last, prev, rtouched):
    """Per-row overlap / order / alignment statistics; returns the number of touched rows."""
    nr = 0
    n_items = len(iptr) - 1
    for j in range(len(seeds)):
        s = seeds[j]
        if s < 0 or s >= n_items:
            continue
        a = iptr[s]
        n = iptr[s + 1] - a
        if n == 0:
            continue
        m = min(n, cap)
        for k in range(m):
            i = a + (k * n) // m
            r = irow[i]
            p = ipos[i]
            if cnt[r] == 0:
                rtouched[nr] = r
                nr += 1
                wsum[r] = sw[j]
                cnt[r] = 1
                nord[r] = 0
                ali[r] = 0.0
                last[r] = p
            else:
                wsum[r] += sw[j]
                cnt[r] += 1
                if p > prev[r]:
                    nord[r] += 1
                if p > last[r]:
                    last[r] = p
            ali[r] += 1.0 / (1.0 + abs(np.int64(p) - j))
            prev[r] = p
    return nr


@njit(cache=True, nogil=True)
def _weights(nr, rtouched, wsum, cnt, nord, ali, wtot, n, alpha, bo, bp, minm, rownorm, sims, cnts):
    """Weight (sims) and number of matched visible tracks (cnts) of every touched row; resets cnt; returns the max weight."""
    mx = 0.0
    for x in range(nr):
        r = rtouched[x]
        w = 0.0
        if cnt[r] >= minm:
            w = (wsum[r] / wtot) ** alpha * rownorm[r]
            if n > 1:
                w *= 1.0 + bo * nord[r] / (n - 1)
            w *= 1.0 + bp * ali[r] / n
        sims[x] = w
        cnts[x] = cnt[r]
        cnt[r] = 0                                         # reset the row scratch
        if w > mx:
            mx = w
    return mx


@njit(cache=True, nogil=True)
def _score(nr, rtouched, wsum, cnt, nord, ali, last, wtot, n, alpha, bo, bp, minm, K, rownorm, seq, indptr,
           decf, back, acc, touched):
    """Row weights, top-K rows, then the tracks of those rows into acc; returns the number of touched tids."""
    sims = np.empty(nr, np.float32)
    cnts = np.empty(nr, np.int16)
    mx = _weights(nr, rtouched, wsum, cnt, nord, ali, wtot, n, alpha, bo, bp, minm, rownorm, sims, cnts)
    if mx <= 0.0:
        return 0
    thr = 0.0
    if nr > K:
        thr = np.partition(sims, nr - K)[nr - K]
    wf = len(decf) - 1
    nt = 0
    for x in range(nr):
        wr = sims[x]
        if wr < thr or wr <= 0.0:
            continue
        r = rtouched[x]
        lo = indptr[r]
        L = indptr[r + 1] - lo
        p = np.int64(last[r])
        for q in range(L):
            if q == p:
                continue
            wd = decf[min(q - p, wf)] if q > p else back
            if wd <= 0.0:
                continue
            t = seq[lo + q]
            v = acc[t]
            if v == 0.0:
                touched[nt] = t
                nt += 1
            acc[t] = v + wr * wd
    return nt


@njit(cache=True, nogil=True)
def _collect(acc, touched, nt, keep):
    """Touched tids and their scores (acc reset); only the `keep` best (ties included) when there are many."""
    tids = touched[:nt].copy()
    sc = np.empty(nt, np.float32)
    for x in range(nt):
        t = tids[x]
        sc[x] = acc[t]
        acc[t] = 0.0
    if nt > 2 * keep:
        thr = np.partition(sc, nt - keep)[nt - keep]
        m = sc >= thr
        return tids[m], sc[m]
    return tids, sc


def make_worker_for(config):
    def make_worker(base):
        seq, indptr = np.asarray(base.seq), base.indptr
        iptr, irow, ipos = base.inv()
        irow, ipos = np.asarray(irow), np.asarray(ipos)
        freq = base.freq.astype(np.float64)
        lens = np.maximum(base.lens, 1).astype(np.float64)
        n_items, n_rows = base.n_items, base.n_rows
        cfgs, seedw, rownorm = {}, {}, {}
        for i, name in enumerate(SCEN_NAMES):
            c = dict(config[name])
            d = np.arange(1, WMAX + 1, dtype=np.float64) ** -c["pd"]
            c["decf"] = np.concatenate([[0.0], d]).astype(np.float32)
            cfgs[i] = c
            if c["rho"] not in seedw:
                seedw[c["rho"]] = (1.0 / (np.maximum(freq - 1.0, 0.0) ** c["rho"] + 1.0)).astype(np.float32)
            if c["a"] not in rownorm:
                rownorm[c["a"]] = (lens ** -c["a"]).astype(np.float32)
        st = {}                                            # per-process scratch, allocated after the fork
        verbose = bool(os.environ.get("DC_VERBOSE"))

        def scratch():
            if st.get("pid") != os.getpid():
                st.clear()
                st["pid"] = os.getpid()
                st["acc"] = np.zeros(n_items, np.float32)
                st["touched"] = np.empty(n_items, np.int32)
                st["wsum"] = np.zeros(n_rows, np.float32)
                st["ali"] = np.zeros(n_rows, np.float32)
                st["cnt"] = np.zeros(n_rows, np.int16)
                st["nord"] = np.zeros(n_rows, np.int16)
                st["last"] = np.zeros(n_rows, np.int16)
                st["prev"] = np.zeros(n_rows, np.int16)
                st["rtouched"] = np.empty(n_rows, np.int32)
            return st

        def one(seeds, c, s):
            known = (seeds >= 0) & (seeds < n_items)
            sw = np.where(known, seedw[c["rho"]][np.clip(seeds, 0, n_items - 1)], 0.0).astype(np.float32)
            wtot = float(sw.sum())                         # unknown or unseen tracks still count in the denominator
            if wtot <= 0.0:
                return EMPTY
            nr = _match(seeds, sw, iptr, irow, ipos, c["cap"], s["wsum"], s["cnt"], s["nord"], s["ali"], s["last"],
                        s["prev"], s["rtouched"])
            if nr == 0:
                return EMPTY
            nt = _score(nr, s["rtouched"], s["wsum"], s["cnt"], s["nord"], s["ali"], s["last"], np.float32(wtot),
                        len(seeds), np.float32(c["alpha"]), np.float32(c["bo"]), np.float32(c["bp"]), c["minm"], c["K"],
                        rownorm[c["a"]], seq, indptr, c["decf"], np.float32(c["back"]), s["acc"], s["touched"])
            if nt == 0:
                return EMPTY
            return _collect(s["acc"], s["touched"], nt, TOPN + len(seeds))

        def fn(chunk):
            s = scratch()
            t0 = time.time()
            res = []
            for _, scen, _, seeds in chunk:
                if len(seeds) == 0:
                    res.append(EMPTY)
                    continue
                res.append(one(np.ascontiguousarray(seeds, np.int32), cfgs[scen], s))
            if verbose:
                print(f"    pid {os.getpid()}: {len(chunk)} queries, {1000 * (time.time() - t0) / max(len(chunk), 1):.2f} ms/query",
                      flush=True)
            return res

        t0 = time.time()
        fn([(0, SCEN_NAMES.index(name), None, np.zeros(2, np.int32)) for name in SCEN_NAMES])   # compile before the fork
        st.clear()
        log(f"[prefix] kernels ready in {time.time() - t0:.1f}s")
        return fn
    return make_worker


def parse_overrides(pairs):
    """`k=v` applies to every scenario, `<scenario>.k=v` to one."""
    config = {k: dict(v) for k, v in CONFIG.items()}
    for p in pairs:
        key, val = p.split("=", 1)
        scen, _, k = key.rpartition(".")
        if scen and scen not in config:
            raise SystemExit(f"unknown scenario `{scen}`")
        if k not in PREFIX:
            raise SystemExit(f"unknown parameter `{k}`")
        v = type(PREFIX[k])(float(val))
        for name in ([scen] if scen else list(config)):
            config[name][k] = v
    return config


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("sets", nargs="*")
    ap.add_argument("--name", default="prefix")
    ap.add_argument("--procs", type=int, default=int(os.environ.get("DC_PROCS", "6")))
    ap.add_argument("--set", action="append", default=[], dest="overrides")
    a = ap.parse_args()
    config = parse_overrides(a.overrides)
    for name in ("title+10", "title+25rand"):
        log(f"[{a.name}] {name}: {config[name]}")
    run_generator(a.name, make_worker_for(config), sets=a.sets or None, procs=a.procs, chunk=100)
