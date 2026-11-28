"""Re-ranker features v3 = v2 + score / rank / relative score of extra generators for every candidate row.

  uv run python -m dc.feats3 [sets...]     env: SRC (v2), DST (v3), GENS (knn_next) comma-separated
A generator that did not propose the row gives score 0 and rank 2000.
"""
import os
import sys

import numpy as np

from dc.common import FEATS, KEY, Queries, load_cands, log
from dc.feats2 import FEATURES as F2

SRC = os.environ.get("SRC", "v2")
DST = os.environ.get("DST", "v3")
GENS = os.environ.get("GENS", "knn_next").split(",")
FEATURES = F2 + [f"{g}_{c}" for g in GENS for c in ("score", "rank", "rel")]


def lookup(q, ptr, tid, gen):
    gptr, gtid, gscore = load_cands(gen, q)
    nq = q.n
    gr = np.repeat(np.arange(nq), np.diff(gptr))
    gkey = gr * KEY + gtid
    gpos = np.arange(len(gtid)) - gptr[gr]
    o = np.argsort(gkey)
    gkey, gscore_s, gpos = gkey[o], gscore[o], gpos[o]
    gmax = np.zeros(nq)
    ne = np.diff(gptr) > 0
    gmax[ne] = gscore[gptr[:-1][ne]]
    r = np.repeat(np.arange(nq), np.diff(ptr))
    key = r * KEY + tid
    j = np.clip(np.searchsorted(gkey, key), 0, max(len(gkey) - 1, 0))
    f = gkey[j] == key if len(gkey) else np.zeros(len(key), bool)
    sc = np.where(f, gscore_s[j], 0).astype(np.float32)
    rk = np.where(f, gpos[j], 2000).astype(np.float32)
    rel = (sc / np.maximum(gmax[r], 1e-12)).astype(np.float32)
    return sc, rk, rel


def build(set_name):
    X2 = np.load(FEATS / SRC / f"{set_name}.X.npy", mmap_mode="r")
    k = dict(np.load(FEATS / SRC / f"{set_name}.keys.npz"))
    q = Queries(set_name)
    ptr, tid = k["ptr"], k["tid"]
    assert len(ptr) - 1 == q.n
    cols = []
    for g in GENS:
        cols.extend(lookup(q, ptr, tid, g))
    d = FEATS / DST
    d.mkdir(parents=True, exist_ok=True)
    R = len(tid)
    out = np.lib.format.open_memmap(d / f"{set_name}.X.npy", mode="w+", dtype=np.float32, shape=(R, len(FEATURES)))
    step = 2_000_000
    for j in range(0, R, step):
        out[j:j + step, :len(F2)] = X2[j:j + step]
        out[j:j + step, len(F2):] = np.stack([c[j:j + step] for c in cols], 1)
    out.flush()
    np.savez(d / f"{set_name}.keys.npz", **k)
    log(f"[{DST}] {set_name}: {q.n:,} queries, {R:,} rows, {len(FEATURES)} features "
        f"(rows found by {', '.join(f'{g} {np.mean(cols[3 * i] > 0):.2f}' for i, g in enumerate(GENS))})")


if __name__ == "__main__":
    for s in sys.argv[1:]:
        build(s)
