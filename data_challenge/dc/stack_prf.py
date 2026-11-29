"""Second pass, pseudo-relevance feedback (block `prf`, appended by dc.feats9 with V9_RAW="px st prf").

The 20 best first-pass predictions of a query act as pseudo visible tracks: co-occurrence of every candidate with
them in the base, same normalisation as the v8 `ii_*` features, each pseudo track weighted by the precision observed
at its rank (see dc.stack_feats); a candidate never counts with itself. Ported from explore/stack2.py.
  pf2_wsum, pf2_max, pf2_nz, pf2_near, pf2_top5

  python -m dc.stack_prf [sets...]     env: ST_P1 (p1/lr), ST_NAME (st: where prec.npy is), NN_VER (v8), DC_PROCS
  -> data/extra/prf/<set>.npy     (run dc.stack_feats on rr_train first: it writes the rank -> precision curve)
"""
import multiprocessing as mp
import os
import sys

import numba as nb
import numpy as np

from dc.common import DATA, FEATS, Base, log, mode_of

P1 = os.environ.get("ST_P1", "p1/lr")
ST = os.environ.get("ST_NAME", "st")
VER = os.environ.get("NN_VER", "v8")
NAME = os.environ.get("PRF_NAME", "prf")                     # output block (prf, prfb, ...: one per first pass)
NEW = ["pf2_wsum", "pf2_max", "pf2_nz", "pf2_near", "pf2_top5"]
CAP = 1500
K = 20
G = {}


@nb.njit(cache=True)
def prf(pseudo, w, cand, seq, indptr, iptr, irow, ipos, freq, cap, slot, out):
    n, m = len(pseudo), len(cand)
    for j in range(m):
        slot[cand[j]] = j
    co = np.zeros(m, np.float64)
    near = np.zeros(m, np.float64)
    wtot = 0.0
    for k in range(n):
        s = pseudo[k]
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
        wtot += w[k]
        for j in range(m):
            if co[j] > 0 and cand[j] != s:
                v = co[j] / np.sqrt(ns * max(freq[cand[j]], 1.0))
                out[j, 0] += w[k] * v
                if v > out[j, 1]:
                    out[j, 1] = v
                out[j, 2] += 1.0
                out[j, 3] += w[k] * near[j] / np.sqrt(ns * max(freq[cand[j]], 1.0))
                if k < 5:
                    out[j, 4] += w[k] * v
    for j in range(m):
        if wtot > 0:
            out[j, 0] /= wtot
            out[j, 3] /= wtot
        out[j, 2] /= max(n, 1)
        slot[cand[j]] = -1


def chunk(lo_hi):
    ptr, tid, pr, rank, base = G["ptr"], G["tid"], G["pr"], G["rank"], G["base"]
    if "slot" not in G:
        G["slot"] = np.full(base.n_items, -1, np.int32)
        G["seq"] = np.asarray(base.seq)
        G["irow"], G["ipos"] = np.asarray(G["inv"][1]), np.asarray(G["inv"][2])
        G["freq"] = base.freq.astype(np.float64)
    lo, hi = lo_hi
    out = np.zeros((ptr[hi] - ptr[lo], len(NEW)), np.float64)
    for i in range(lo, hi):
        a, e = ptr[i], ptr[i + 1]
        if a == e:
            continue
        r = rank[a:e]
        sel = np.where(r < K)[0]
        sel = sel[np.argsort(r[sel])]
        prf(np.ascontiguousarray(tid[a:e][sel], np.int32), pr[a:e][sel].astype(np.float64), np.ascontiguousarray(tid[a:e], np.int32),
            G["seq"], base.indptr, G["inv"][0], G["irow"], G["ipos"], G["freq"], CAP, G["slot"], out[a - ptr[lo]:e - ptr[lo]])
    return out.astype(np.float32)


def build(set_name):
    k = np.load(FEATS / VER / f"{set_name}.keys.npz")
    ptr, tid = k["ptr"], k["tid"]
    nq = len(ptr) - 1
    s = np.load(DATA / P1 / f"{set_name}.npy").astype(np.float64)
    assert len(s) == len(tid)
    qi = np.repeat(np.arange(nq), np.diff(ptr)).astype(np.int64)
    v = np.nan_to_num(np.where(s < -1e20, np.nan, s), nan=-1e30)
    o = np.lexsort((-v, qi))
    rank = np.empty(len(s), np.int64)
    rank[o] = np.arange(len(s)) - ptr[qi[o]]
    pr = np.load(DATA / "extra" / ST / "prec.npy")[np.minimum(rank, 999)]
    mode = mode_of(set_name)
    if G.get("mode") != mode:
        for key in ("slot", "seq", "irow", "ipos", "freq"):
            G.pop(key, None)
        base = Base(mode)
        G.update(mode=mode, base=base, inv=base.inv())
    G.update(ptr=ptr, tid=tid, pr=pr, rank=rank)
    step = 100
    with mp.get_context("fork").Pool(int(os.environ.get("DC_PROCS", 5))) as pool:
        parts = pool.map(chunk, [(i, min(i + step, nq)) for i in range(0, nq, step)], chunksize=2)
    E = np.concatenate(parts)
    d = DATA / "extra" / NAME
    d.mkdir(parents=True, exist_ok=True)
    np.save(d / f"{set_name}.npy", E)
    msg = f"[{NAME}] {set_name}: {nq:,} queries, {len(E):,} rows, {len(NEW)} columns"
    if "label" in k.files and k["label"].any():
        y = k["label"]
        msg += " · mean on hidden / other rows: " + ", ".join(f"{n} {np.nanmean(E[y == 1, j]):.4g}/{np.nanmean(E[y == 0, j]):.4g}" for j, n in enumerate(NEW))
    log(msg)


if __name__ == "__main__":
    for s in sys.argv[1:]:
        build(s)
