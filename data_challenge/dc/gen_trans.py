"""Generator: sequential transitions (VSKNN / STAN family), computed on the fly over the inverted index.

For every visible track s of a query, walk the base playlists that contain s (rows + position of s in the row) and
add to every track sitting after it (positions +1 .. +w), and optionally before it (-1 .. -wb):

    seed weight(s) * row weight(r) * decay(distance)

  seed weight = 1/((f-1)^rho + 1)  x  recency 1/(1+k)^pr   (k = 0 for the last visible track; pr = 0: no recency)
  row weight  = 1/len(r)^a
  decay       = 1/d^pd forward, back/d^pd backward
  a track seen in more than `cap` playlists only walks `cap` of them (deterministic stride, counts rescaled)
  the final score may be divided by (candidate frequency + 1)^beta

mode "sess" (VSKNN spirit): a neighbour playlist weighs the sum of the seed weights it contains / len^a, top-K
neighbours, (s/max)^alpha, and only what follows its LAST matched visible track scores at full weight
(decay 1/d^pd, tracks before it x `back`).
mode "mix": trans/max + mix * sess/max.

No track x track matrix, no base.M(): only base.seq / base.indptr / base.inv() (memmaps) plus a dense float32
accumulator per worker, reset through the list of touched indices.

  uv run python -m dc.gen_trans [sets...] [--name trans] [--procs 6] [--set w=30 --set title+25rand.pd=0.3 ...]
      -> data/cands/<name>/<set>.parquet        (DC_PROCS overrides the default number of processes)
"""
import argparse
import os
import time

import numpy as np
from numba import njit

from dc.common import SCEN, SCEN_NAMES, TOPN, log, run_generator

EMPTY = (np.zeros(0, np.int32), np.zeros(0, np.float32))

# one setting for the prefix scenarios, one for the random draw (no recency, symmetric window)
PREFIX = dict(mode="trans", w=100, wb=100, back=0.5, pd=0.5, pr=0.5, rho=0.4, a=0.5, cap=3000, beta=0.0,
              K=1000, alpha=2.0, mix=0.5)
RANDOM = dict(PREFIX, pr=0.0, back=1.0, pd=0.25)
CONFIG = {name: dict(RANDOM if rand else PREFIX) for name, _, _, rand, _ in SCEN}
CONFIG["control"] = dict(PREFIX)


@njit(cache=True, nogil=True)
def _walk(seeds, sw, seq, indptr, iptr, irow, ipos, rownorm, decf, decb, cap, acc, touched):
    """Transition scores into acc; returns the number of touched tids."""
    nt = 0
    wf = len(decf) - 1
    wb = len(decb) - 1
    n_items = len(iptr) - 1
    for j in range(len(seeds)):
        s = seeds[j]
        if s < 0 or s >= n_items or sw[j] <= 0.0:
            continue
        a = iptr[s]
        n = iptr[s + 1] - a
        if n == 0:
            continue
        m = min(n, cap)
        scale = sw[j] * (n / m)
        for k in range(m):
            i = a + (k * n) // m
            r = irow[i]
            p = np.int64(ipos[i])
            lo = indptr[r]
            L = indptr[r + 1] - lo
            wr = scale * rownorm[r]
            e = min(L - 1, p + wf)
            for q in range(p + 1, e + 1):
                t = seq[lo + q]
                v = acc[t]
                if v == 0.0:
                    touched[nt] = t
                    nt += 1
                acc[t] = v + wr * decf[q - p]
            b = max(0, p - wb)
            for q in range(b, p):
                t = seq[lo + q]
                v = acc[t]
                if v == 0.0:
                    touched[nt] = t
                    nt += 1
                acc[t] = v + wr * decb[p - q]
    return nt


@njit(cache=True, nogil=True)
def _session(seeds, sw, seq, indptr, iptr, irow, ipos, rownorm, decf, back, cap, K, alpha, acc, touched,
             racc, rlast, rtouched):
    """Session-style neighbourhood into acc; returns the number of touched tids."""
    nr = 0
    n_items = len(iptr) - 1
    for j in range(len(seeds)):
        s = seeds[j]
        if s < 0 or s >= n_items or sw[j] <= 0.0:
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
            if racc[r] == 0.0:
                rtouched[nr] = r
                nr += 1
                rlast[r] = p
            elif p > rlast[r]:
                rlast[r] = p
            racc[r] += sw[j]
    if nr == 0:
        return 0
    sims = np.empty(nr, np.float32)
    for x in range(nr):
        r = rtouched[x]
        sims[x] = racc[r] * rownorm[r]
        racc[r] = 0.0
    thr = 0.0
    if nr > K:
        thr = np.partition(sims, nr - K)[nr - K]
    mx = sims.max()
    wf = len(decf) - 1
    nt = 0
    for x in range(nr):
        if sims[x] < thr:
            continue
        r = rtouched[x]
        wr = (sims[x] / mx) ** alpha
        lo = indptr[r]
        L = indptr[r + 1] - lo
        p = np.int64(rlast[r])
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
def _merge(acc, touched, nt, acc2, touched2, nt2, mix):
    """acc <- acc/max(acc) + mix * acc2/max(acc2); resets acc2; returns the new number of touched tids."""
    mx = 0.0
    for x in range(nt):
        mx = max(mx, acc[touched[x]])
    if mx > 0.0:
        for x in range(nt):
            acc[touched[x]] /= mx
    mx2 = 0.0
    for x in range(nt2):
        mx2 = max(mx2, acc2[touched2[x]])
    for x in range(nt2):
        t = touched2[x]
        if acc[t] == 0.0:
            touched[nt] = t
            nt += 1
        acc[t] += mix * acc2[t] / mx2
        acc2[t] = 0.0
    return nt


@njit(cache=True, nogil=True)
def _collect(acc, touched, nt, popw, use_pop, keep):
    """Touched tids and their scores (acc reset); only the `keep` best (ties included) when there are many."""
    tids = touched[:nt].copy()
    sc = np.empty(nt, np.float32)
    for x in range(nt):
        t = tids[x]
        sc[x] = acc[t] * popw[t] if use_pop else acc[t]
        acc[t] = 0.0
    if nt > 2 * keep:
        thr = np.partition(sc, nt - keep)[nt - keep]
        m = sc >= thr
        return tids[m], sc[m]
    return tids, sc


def _tables(c):
    d = np.arange(1, max(c["w"], c["wb"], 1) + 1, dtype=np.float64) ** -c["pd"]
    decf = np.concatenate([[0.0], d[:c["w"]]]).astype(np.float32)
    decb = np.concatenate([[0.0], c["back"] * d[:c["wb"]]]).astype(np.float32) if c["back"] > 0 else np.zeros(1, np.float32)
    return decf, decb


def make_worker_for(config):
    def make_worker(base):
        seq, indptr = np.asarray(base.seq), base.indptr
        iptr, irow, ipos = base.inv()
        irow, ipos = np.asarray(irow), np.asarray(ipos)
        freq = base.freq.astype(np.float64)
        lens = np.maximum(base.lens, 1).astype(np.float64)
        n_items, n_rows = base.n_items, base.n_rows
        cfgs, seedw, rownorm, popw = {}, {}, {}, {0.0: np.zeros(1, np.float32)}
        for i, name in enumerate(SCEN_NAMES):
            c = dict(config[name])
            c["decf"], c["decb"] = _tables(c)
            cfgs[i] = c
            if c["rho"] not in seedw:
                seedw[c["rho"]] = (1.0 / (np.maximum(freq - 1.0, 0.0) ** c["rho"] + 1.0)).astype(np.float32)
            if c["a"] not in rownorm:
                rownorm[c["a"]] = (lens ** -c["a"]).astype(np.float32)
            if c["beta"] not in popw:
                popw[c["beta"]] = ((freq + 1.0) ** -c["beta"]).astype(np.float32)
        st = {}                                              # per-process scratch, allocated after the fork
        verbose = bool(os.environ.get("DC_VERBOSE"))

        def scratch():
            if st.get("pid") != os.getpid():
                st.clear()
                st["pid"] = os.getpid()
                st["acc"] = np.zeros(n_items, np.float32)
                st["touched"] = np.empty(n_items, np.int32)
                if any(c["mode"] != "trans" for c in cfgs.values()):
                    st["racc"] = np.zeros(n_rows, np.float32)
                    st["rlast"] = np.zeros(n_rows, np.int16)
                    st["rtouched"] = np.empty(n_rows, np.int32)
                if any(c["mode"] == "mix" for c in cfgs.values()):
                    st["acc2"] = np.zeros(n_items, np.float32)
                    st["touched2"] = np.empty(n_items, np.int32)
            return st

        def one(seeds, c, s):
            n = len(seeds)
            sw = seedw[c["rho"]][np.clip(seeds, 0, n_items - 1)]
            if c["pr"]:
                sw = sw * ((n - np.arange(n, dtype=np.float32)) ** -c["pr"]).astype(np.float32)
            sw = np.ascontiguousarray(sw, np.float32)
            rn = rownorm[c["a"]]
            acc, touched = s["acc"], s["touched"]
            if c["mode"] == "sess":
                nt = _session(seeds, sw, seq, indptr, iptr, irow, ipos, rn, c["decf"], np.float32(c["back"]), c["cap"],
                              c["K"], c["alpha"], acc, touched, s["racc"], s["rlast"], s["rtouched"])
            else:
                nt = _walk(seeds, sw, seq, indptr, iptr, irow, ipos, rn, c["decf"], c["decb"], c["cap"], acc, touched)
                if c["mode"] == "mix":
                    nt2 = _session(seeds, sw, seq, indptr, iptr, irow, ipos, rn, c["decf"], np.float32(c["back"]), c["cap"],
                                   c["K"], c["alpha"], s["acc2"], s["touched2"], s["racc"], s["rlast"], s["rtouched"])
                    nt = _merge(acc, touched, nt, s["acc2"], s["touched2"], nt2, np.float32(c["mix"]))
            return _collect(acc, touched, nt, popw[c["beta"]], c["beta"] != 0.0, TOPN + n)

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
                print(f"    pid {os.getpid()}: {len(chunk)} queries, {1000 * (time.time() - t0) / max(len(chunk), 1):.1f} ms/query",
                      flush=True)
            return res

        t0 = time.time()
        fn([(0, SCEN_NAMES.index(name), None, np.zeros(1, np.int32)) for name in SCEN_NAMES])   # compile before the fork
        st.clear()
        log(f"[trans] kernels ready in {time.time() - t0:.1f}s")
        return fn
    return make_worker


def parse_overrides(pairs):
    """`k=v` applies to every scenario, `<scenario>.k=v` to one."""
    config = {k: dict(v) for k, v in CONFIG.items()}
    for p in pairs:
        key, val = p.split("=", 1)
        scen, _, k = key.rpartition(".")
        if scen and scen not in config:                    # a dot inside a scenario-less key cannot happen: fail loudly
            raise SystemExit(f"unknown scenario `{scen}`")
        if k not in PREFIX:
            raise SystemExit(f"unknown parameter `{k}`")
        v = val if k == "mode" else type(PREFIX[k])(float(val))
        for name in ([scen] if scen else list(config)):
            config[name][k] = v
    return config


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("sets", nargs="*")
    ap.add_argument("--name", default="trans")
    ap.add_argument("--procs", type=int, default=int(os.environ.get("DC_PROCS", "6")))
    ap.add_argument("--set", action="append", default=[], dest="overrides")
    a = ap.parse_args()
    config = parse_overrides(a.overrides)
    for name in ("title+10", "title+25rand"):
        log(f"[{a.name}] {name}: {config[name]}")
    run_generator(a.name, make_worker_for(config), sets=a.sets or None, procs=a.procs, chunk=100)
