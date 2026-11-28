"""Generator: neighbourhood continuation. Same neighbours as dc.gen_knn (K1000, alpha 2), but a neighbour only votes
for the tracks that come AFTER the last visible track it contains, with weight sim * decay(distance after it).

For title+25rand (visible tracks are a random sample, not a prefix) every track of the neighbour votes, like knn.
  uv run python -m dc.gen_knn_next [sets...]        env: KN_K (1000), KN_ALPHA (2), KN_TAU (20)
"""
import os
import sys

import numba as nb
import numpy as np
import scipy.sparse as sp

from dc.common import SCEN_ID, run_generator

K = int(os.environ.get("KN_K", 1000))
ALPHA = float(os.environ.get("KN_ALPHA", 2))
TAU = float(os.environ.get("KN_TAU", 20))
RHO = 0.4
EMPTY = (np.zeros(0, np.int32), np.zeros(0, np.float32))
RAND = SCEN_ID["title+25rand"]


@nb.njit(cache=True)
def vote(rows, sims, seq, indptr, seeds_sorted, tau, after_only, acc, touched, n_touched):
    for j in range(len(rows)):
        r, s = rows[j], sims[j]
        a, b = indptr[r], indptr[r + 1]
        last = -1
        if after_only:
            for p in range(a, b):                       # last position of a visible track in this neighbour
                t = seq[p]
                k = np.searchsorted(seeds_sorted, t)
                if k < len(seeds_sorted) and seeds_sorted[k] == t:
                    last = p - a
        start = a + last + 1 if after_only else a
        for p in range(start, b):
            t = seq[p]
            w = s * np.exp(-(p - a - last - 1) / tau) if after_only else s
            if acc[t] == 0.0:
                touched[n_touched] = t
                n_touched += 1
            acc[t] += w
    return n_touched


def make_worker(base):
    M, MT = base.M(), base.MT()
    freq = base.freq.astype(np.float64)
    w = (1.0 / (np.maximum(freq - 1.0, 0.0) ** RHO + 1.0)).astype(np.float32)
    norm = (np.maximum(base.lens, 1) ** 0.5).astype(np.float32)
    seq, indptr, n_items = np.asarray(base.seq), base.indptr, base.n_items
    state = {}

    def fn(chunk):
        if "acc" not in state:                           # allocated in the worker, after the fork
            state["acc"] = np.zeros(n_items, np.float64)
            state["touched"] = np.zeros(n_items, np.int32)
        acc, touched = state["acc"], state["touched"]
        seeds = [c[3] for c in chunk]
        sizes = [len(s) for s in seeds]
        res = [EMPTY] * len(chunk)
        if sum(sizes) == 0:
            return res
        Q = sp.csr_matrix((w[np.concatenate(seeds)], (np.repeat(np.arange(len(chunk)), sizes), np.concatenate(seeds))),
                          shape=(len(chunk), n_items))
        S = (Q @ MT).tocsr()
        S.data /= norm[S.indices]
        for i, (_, scen, _, sd) in enumerate(chunk):
            d, rows = S.data[S.indptr[i]:S.indptr[i + 1]], S.indices[S.indptr[i]:S.indptr[i + 1]]
            if len(d) == 0:
                continue
            if len(d) > K:
                sel = np.argpartition(-d, K - 1)[:K]
                d, rows = d[sel], rows[sel]
            sims = (d / d.max()) ** ALPHA
            n = vote(rows.astype(np.int64), sims.astype(np.float64), seq, indptr, np.sort(sd), TAU, scen != RAND,
                     acc, touched, 0)
            t = touched[:n].copy()
            res[i] = (t, acc[t].astype(np.float32))
            acc[t] = 0.0
        return res
    return fn


if __name__ == "__main__":
    run_generator("knn_next", make_worker, sets=sys.argv[1:] or None, procs=int(os.environ.get("DC_PROCS", 6)), chunk=100)
