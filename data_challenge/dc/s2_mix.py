"""S2: weighted average of within-query rank positions, tolerant to rows a model did not score (NaN, e.g. a model from
another candidate tree mapped by dc.s2_map --nan). A model's missing rows take the weighted mean position of the models
that scored them, so candidates that only exist in the larger tree are neither pushed down nor up by the other model.

  python -m dc.s2_mix <out name> model:weight [model:weight ...] [--sets ...]   ->  data/preds/<out>/<set>.npy (-position)
"""
import argparse

import numpy as np

from dc.common import DATA, FEATS, log

ap = argparse.ArgumentParser()
ap.add_argument("out")
ap.add_argument("models", nargs="+")
ap.add_argument("--sets", nargs="*", default=["dev", "dev_uniform", "holdout", "test"])
a = ap.parse_args()
mw = [(m.split(":")[0], float(m.split(":")[1]) if ":" in m else 1.0) for m in a.models]
d = DATA / "preds" / a.out
d.mkdir(parents=True, exist_ok=True)
for s in a.sets:
    ptr = np.load(FEATS / "v8" / f"{s}.keys.npz")["ptr"]
    nq = len(ptr) - 1
    r = np.repeat(np.arange(nq), np.diff(ptr))
    P, M = [], []
    for m, w in mw:
        x = np.load(DATA / "preds" / m / f"{s}.npy").astype(np.float64)
        ok = ~np.isnan(x)
        v = np.where(ok, x, -np.inf)
        o = np.lexsort((-v, r))
        pos = np.empty(len(x)); pos[o] = np.arange(len(x)) - ptr[r[o]]
        P.append(pos); M.append(ok)
    P, M = np.array(P), np.array(M)
    W = np.array([w for _, w in mw])[:, None]
    num = (P * M * W).sum(0); den = (M * W).sum(0)
    fill = num / np.maximum(den, 1e-12)                     # mean position over the models that scored the row
    P = np.where(M, P, fill[None, :])
    out = -(P * W).sum(0) / W.sum()
    np.save(d / f"{s}.npy", out.astype(np.float32))
    log(f"[{a.out}] {s}: rank-position mix of {', '.join(f'{m}x{w:g}' for m, w in mw)}")
