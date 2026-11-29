"""Semantic title score on every candidate row of the queries that have a title (70 % of the test).

The scout's title-only generator (dc/scout_title_emb.py) votes with the tracks of the base titles nearest to the
query's title in the space of a multilingual sentence encoder: it beats the word back-off alone on « titre seul ».
The same vote is read here for the v8 rows of every titled query (« titre + 1 », « titre + 10 », « titre + 25 »),
as one more score for the trees and the listwise networks: the existing title features only match words.

  score(row) = sum over the K nearest distinct base titles u of w(u) * share(track | u)      (0 when no vote)
  K, tau, delta = the values tuned by the scout on the title-only queries of rr_train (30, 0.03, 0.5).
  NaN for queries without a title. Base `val` for the validation sets, `full` for the test.

  python -m dc.title_emb_rows [sets...]     env: STR_NAME (ste_row), STR_K, STR_TAU, STR_DELTA, STR_PROCS (8)
  -> data/nn/<STR_NAME>/<set>.npy   one float32 per v8 row
"""
import os
import sys
from multiprocessing import get_context

import numpy as np
import scipy.sparse as sp

from dc.common import DATA, FEATS, Queries, log, mode_of
from dc.scout_title_emb import TitleIndex

NAME = os.environ.get("STR_NAME", "ste_row")
K = int(os.environ.get("STR_K", 30))
TAU, DELTA = float(os.environ.get("STR_TAU", 0.03)), float(os.environ.get("STR_DELTA", 0.5))
PROCS = int(os.environ.get("STR_PROCS", 8))
G = {}


def chunk(args):
    """Scores of the candidate rows of a block of queries (worker: reads the title x track matrix through fork)."""
    w, j, lo, hi = args
    T, tid = G["T"], G["tid"]
    n = len(w)
    W = sp.csr_matrix((w.ravel(), j.ravel(), np.arange(0, n * w.shape[1] + 1, w.shape[1])), shape=(n, T.shape[0]))
    R = (W @ T).tocsr()
    R.sort_indices()
    out = []
    for r in range(n):
        c = tid[lo[r]:hi[r]]
        ci, cd = R.indices[R.indptr[r]:R.indptr[r + 1]], R.data[R.indptr[r]:R.indptr[r + 1]]
        v = np.zeros(len(c), np.float32)
        if len(ci):
            p = np.minimum(np.searchsorted(ci, c), len(ci) - 1)
            hit = ci[p] == c
            v[hit] = cd[p[hit]]
        out.append(v)
    return out


def main(sets):
    for mode in ("val", "full"):
        todo = [s for s in sets if mode_of(s) == mode]
        if not todo:
            continue
        ix = TitleIndex(mode)
        jobs = {}
        for s in todo:                                  # GPU part first, for every set of this base
            q = Queries(s)
            k = np.load(FEATS / "v8" / f"{s}.keys.npz")
            ptr = k["ptr"]
            idx = np.array([i for i in range(q.n) if q.titles[i] and ptr[i + 1] > ptr[i]], np.int64)
            ws, js = [], []
            for a in range(0, len(idx), 4096):
                sims, nbr = ix.neighbours([q.titles[i] for i in idx[a:a + 4096]])
                sk, jk = sims[:, :K].astype(np.float64), nbr[:, :K]
                w = np.exp((sk - sk[:, :1]) / TAU) * ix.n[jk] ** DELTA
                ws.append((w / w.sum(1, keepdims=True)).astype(np.float32))
                js.append(jk.astype(np.int32))
            jobs[s] = (ptr, k["tid"], idx, np.concatenate(ws), np.concatenate(js))
        G["T"] = ix.T
        for s in todo:                                  # CPU part in forked workers
            ptr, tid, idx, w, j = jobs[s]
            G["tid"] = tid
            out = np.full(len(tid), np.nan, np.float32)
            tasks = [(w[a:a + 256], j[a:a + 256], ptr[idx[a:a + 256]], ptr[idx[a:a + 256] + 1]) for a in range(0, len(idx), 256)]
            with get_context("fork").Pool(PROCS) as pool:
                for t, res in zip(tasks, pool.imap(chunk, tasks, chunksize=1)):
                    for lo, hi, v in zip(t[2], t[3], res):
                        out[lo:hi] = v
            d = DATA / "nn" / NAME
            d.mkdir(parents=True, exist_ok=True)
            np.save(d / f"{s}.npy", out)
            ok = ~np.isnan(out)
            log(f"[{NAME}] {s}: {len(idx):,} titled queries, {ok.mean():.3f} of the rows scored, {(out[ok] > 0).mean():.3f} of them with a vote")
    log(f"[{NAME}] STR DONE")


if __name__ == "__main__":
    main(sys.argv[1:] or ["rr_train", "dev", "dev_uniform", "holdout", "test"])
