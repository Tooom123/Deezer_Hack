"""Generator: playlist neighbourhood (recipe re-implemented from the published description of Kelen et al., 2018).

  query-side track weight 1/((f-1)^rho + 1), similarity / neighbour length^a, top-K neighbours,
  (s / max)^alpha, a track scores the sum over the neighbours that contain it.
  Optional exact-title counts merged with weight lam (sqrt-scaled), and used alone when no neighbour exists.

A recipe maps every scenario to one setting. `ref` is the recipe of the CSV submitted on 28/11 12:45
(best setting per scenario of the original 2,999-playlist grid, replayed in data/logs/ref_grid_replay.log).

  uv run python -m dc.gen_knn ref            -> data/cands/knn_ref/<set>.parquet
  uv run python -m dc.gen_knn K1000_a2       -> data/cands/knn_K1000_a2/<set>.parquet
  uv run python -m dc.gen_knn ref dev test   (only these sets)
"""
import sys

import numpy as np
import scipy.sparse as sp

from dc.common import SCEN_NAMES, run_generator

GRID = {
    "K300_a1":       dict(K=300, rho=0.4, alpha=1),
    "K1000_a2":      dict(K=1000, rho=0.4, alpha=2),
    "K3000_a2":      dict(K=3000, rho=0.4, alpha=2),
    "K3000_a2_pos1": dict(K=3000, rho=0.4, alpha=2, posw=1.0),
    "K3000_a2_t.07": dict(K=3000, rho=0.4, alpha=2, lam=0.07),
}
RECIPES = {
    "ref": {"title_only": "K300_a1", "title+1": "K3000_a2_t.07", "5_notitle": "K300_a1", "10_notitle": "K3000_a2",
            "title+10": "K3000_a2_pos1", "title+25rand": "K1000_a2", "control": "K3000_a2"},
}
EMPTY = (np.zeros(0, np.int32), np.zeros(0, np.float32))
TITLE_CAP = 4000


def make_worker_for(recipe):
    def make_worker(base):
        M, MT = base.M(), base.MT()
        freq = base.freq.astype(np.float64)
        lens = base.lens
        n_items = base.n_items
        title_rows = base.title_rows()
        seq, indptr = base.seq, base.indptr

        def knn(seed_lists, K, rho, alpha, a=0.5, posw=0.0, **_):
            w = (1.0 / (np.maximum(freq - 1.0, 0.0) ** rho + 1.0)).astype(np.float32)
            norm = (np.maximum(lens, 1) ** a).astype(np.float32)
            sizes = [len(s) for s in seed_lists]
            if sum(sizes) == 0:
                return [EMPTY] * len(seed_lists)
            cols = np.concatenate(seed_lists)
            vals = w[cols]
            if posw:
                vals = vals * np.concatenate([1.0 + posw * (np.arange(n) + 1) / max(n, 1) for n in sizes]).astype(np.float32)
            Q = sp.csr_matrix((vals, (np.repeat(np.arange(len(seed_lists)), sizes), cols)), shape=(len(seed_lists), n_items))
            S = (Q @ MT).tocsr()
            S.data /= norm[S.indices]
            nd, ni, nptr = [], [], [0]
            for r in range(len(seed_lists)):
                d, i = S.data[S.indptr[r]:S.indptr[r + 1]], S.indices[S.indptr[r]:S.indptr[r + 1]]
                keep = d > 0
                d, i = d[keep], i[keep]
                if len(d) > K:
                    sel = np.argpartition(-d, K - 1)[:K]
                    d, i = d[sel], i[sel]
                if len(d):
                    d = (d / d.max()) ** alpha
                nd.append(d); ni.append(i); nptr.append(nptr[-1] + len(d))
            Sk = sp.csr_matrix((np.concatenate(nd), np.concatenate(ni), np.asarray(nptr)), shape=S.shape)
            P = (Sk @ M).tocsr()
            return [(P.indices[P.indptr[r]:P.indptr[r + 1]], P.data[P.indptr[r]:P.indptr[r + 1]]) for r in range(len(seed_lists))]

        def title_counts(title):
            rows = title_rows.get(title)
            if rows is None:
                return EMPTY
            if len(rows) > TITLE_CAP:
                rows = np.random.default_rng(len(rows)).choice(rows, TITLE_CAP, replace=False)
            u, c = np.unique(np.concatenate([seq[indptr[r]:indptr[r + 1]] for r in rows]), return_counts=True)
            return u.astype(np.int32), c.astype(np.float32)

        def merge(c1, v1, c2, v2, lam):
            if len(c1) == 0:
                return c2, v2
            if len(c2) == 0 or lam == 0:
                return c1, v1
            cols = np.concatenate([c1, c2])
            vals = np.concatenate([v1 / v1.max(), lam * np.sqrt(v2) / np.sqrt(v2.max())])
            u, inv = np.unique(cols, return_inverse=True)
            out = np.zeros(len(u), np.float32)
            np.add.at(out, inv, vals)
            return u, out

        def fn(chunk):
            res = [None] * len(chunk)
            groups = {}
            for j, (_, scen, _, _) in enumerate(chunk):
                groups.setdefault(recipe[SCEN_NAMES[scen]], []).append(j)
            for cfg_name, js in groups.items():
                cfg = GRID[cfg_name]
                lam = cfg.get("lam", 0.0)
                for j, (c, v) in zip(js, knn([chunk[j][3] for j in js], **cfg)):
                    title = chunk[j][2]
                    if title is not None and (lam or len(c) == 0):
                        c, v = merge(c, v, *title_counts(title), lam)
                    res[j] = (c, v)
            return res
        return fn
    return make_worker


if __name__ == "__main__":
    name = sys.argv[1]
    recipe = RECIPES.get(name) or {s: name for s in SCEN_NAMES}
    run_generator(f"knn_{name}", make_worker_for(recipe), sets=sys.argv[2:] or None, procs=6, chunk=100)
