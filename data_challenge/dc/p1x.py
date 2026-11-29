"""Leak-free pseudo first pass: mean within-query percentile rank of scorers trained on base `val` only.

The S2 networks pick their top K rows from a first pass and read its score as a feature. A LightGBM first pass has to
be out of fold on rr_train (an hour for the 1,000-candidate tree). The scorers below never saw a label of rr_train,
so their rank average needs no folds: it gives a second, earlier and different top-K selection for the networks.

  P1X_NAMES="s1_ens18:2 x_cknn_ens12_vote:1 x_cknn_ens12_item:1" P1X_OUT=p1x python -m dc.p1x rr_train dev ...
  -> data/<P1X_OUT>/lr/<set>.npy and data/preds/<P1X_OUT>/<set>.npy   (one float32 per v8 row, higher = better)
"""
import os
import sys

import numpy as np

from dc.common import DATA, FEATS, log
from dc.ens import pct_rank

NAMES = [x.split(":") for x in os.environ.get("P1X_NAMES", "s1_ens18:2 x_cknn_ens12_vote:1 x_cknn_ens12_item:1").split()]
OUT = os.environ.get("P1X_OUT", "p1x")


def main(sets):
    for s in sets:
        ptr = np.load(FEATS / "v8" / f"{s}.keys.npz")["ptr"]
        acc, tot = 0.0, 0.0
        for name, w in NAMES:
            v = np.load(DATA / "nn" / name / f"{s}.npy").astype(np.float64)
            assert len(v) == ptr[-1], f"{name}/{s}: {len(v)} scores for {ptr[-1]} rows"
            miss = float(np.isnan(v).mean())
            acc = acc + float(w) * pct_rank(np.where(np.isnan(v), -1e30, v), ptr)
            tot += float(w)
            log(f"[{OUT}] {s}: {name} x{w}, rows without score {miss:.3f}")
        out = (acc / tot).astype(np.float32)
        for d in (DATA / OUT / "lr", DATA / "preds" / OUT):
            d.mkdir(parents=True, exist_ok=True)
            np.save(d / f"{s}.npy", out)
    log(f"[{OUT}] P1X DONE")


if __name__ == "__main__":
    main(sys.argv[1:] or ["rr_train", "dev", "dev_uniform", "holdout", "test"])
