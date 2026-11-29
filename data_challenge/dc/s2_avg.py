"""S2: average the per-row scores of several S2 nets (same top-K rows, e.g. several seeds) into one prediction folder.

  python -m dc.s2_avg <out name> <model> [<model> ...] [--sets dev dev_uniform holdout test]
Top-K rows hold 100 + logit in every input, rows beyond the top K hold -(first-pass position) / 1000 in every input,
so the mean of the raw scores keeps the beyond-K rows below the top-K rows and in first-pass order.
"""
import argparse

import numpy as np

from dc.common import DATA, log

ap = argparse.ArgumentParser()
ap.add_argument("out")
ap.add_argument("models", nargs="+")
ap.add_argument("--rank", action="store_true", help="average within-query percentile ranks (as dc.ens) instead of raw scores; model:weight allowed")
ap.add_argument("--sets", nargs="*", default=["dev", "dev_uniform", "holdout", "test"])
a = ap.parse_args()
d = DATA / "preds" / a.out
d.mkdir(parents=True, exist_ok=True)
for s in a.sets:
    if a.rank:
        from dc.common import FEATS
        from dc.ens import pct_rank
        ptr = np.load(FEATS / "v8" / f"{s}.keys.npz")["ptr"]
        mw = [(m.split(":")[0], float(m.split(":")[1]) if ":" in m else 1.0) for m in a.models]
        out = sum(w * pct_rank(np.load(DATA / "preds" / m / f"{s}.npy").astype(np.float64), ptr) for m, w in mw)
        np.save(d / f"{s}.npy", (out / sum(w for _, w in mw)).astype(np.float32))
        log(f"[{a.out}] {s}: rank average of {len(mw)} models")
        continue
    P = [np.load(DATA / "preds" / m / f"{s}.npy").astype(np.float64) for m in a.models]
    assert all(len(p) == len(P[0]) for p in P)
    np.save(d / f"{s}.npy", np.mean(P, 0).astype(np.float32))
    log(f"[{a.out}] {s}: mean of {len(P)} nets")
