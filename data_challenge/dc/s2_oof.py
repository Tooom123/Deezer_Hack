"""S2 -> feature for a tree re-ranker: the listwise net's score of every v8 row, out of fold on rr_train.

Fold models (dc.s2_train --fold f, names <prefix>_f<f>) each score their own fold of rr_train and every other set;
rr_train takes the out-of-fold scores, the other sets the mean of the fold models. The value written is the net's
logit standardised inside the query over its top-K rows (scale-free), NaN beyond the top K.

  python -m dc.s2_oof <prefix> <out name> [--nfold 5]  ->  data/nn/<out name>/<set>.npy   (for dc.feats9 NN_NAMES)
"""
import argparse

import numpy as np

from dc.common import DATA, FEATS, log

ap = argparse.ArgumentParser()
ap.add_argument("prefix")
ap.add_argument("out")
ap.add_argument("--nfold", type=int, default=5)
ap.add_argument("--sets", nargs="*", default=["rr_train", "dev", "dev_uniform", "holdout", "test"])
a = ap.parse_args()
d = DATA / "nn" / a.out
d.mkdir(parents=True, exist_ok=True)
for s in a.sets:
    P = [np.load(DATA / "preds" / f"{a.prefix}_f{f}" / f"{s}.npy").astype(np.float64) for f in range(a.nfold)]
    if s == "rr_train":
        p = np.full(len(P[0]), np.nan)
        for x in P:
            m = ~np.isnan(x)
            p[m] = x[m]
        assert not np.isnan(p).any(), "a fold is missing"
    else:
        p = np.mean(P, 0)
    ptr = np.load(FEATS / "v8" / f"{s}.keys.npz")["ptr"]
    nq = len(ptr) - 1
    r = np.repeat(np.arange(nq), np.diff(ptr))
    ink = p > 50                                                  # top-K rows hold 100 + logit
    v = np.where(ink, p - 100, 0.0)
    n = np.maximum(np.bincount(r, weights=ink, minlength=nq), 1)
    mean = np.bincount(r, weights=v, minlength=nq) / n
    sd = np.sqrt(np.bincount(r, weights=ink * (v - mean[r]) ** 2, minlength=nq) / n) + 1e-6
    z = np.where(ink, (v - mean[r]) / sd[r], np.nan).astype(np.float32)
    np.save(d / f"{s}.npy", z)
    log(f"[{a.out}] {s}: {len(z):,} rows, {ink.mean():.1%} scored")
