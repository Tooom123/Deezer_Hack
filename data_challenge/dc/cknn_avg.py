"""Average several contrastive-neighbourhood encoders of the exploration session (explore/cknn2.py) into one scorer,
with the explorer's rule: vote = mean of the votes; item = mean of the item scores standardised inside the query.

  python -m dc.cknn_avg <out prefix> <tag> [<tag> ...]      env: DC_EXPLORE (where explore.cknn2 wrote nn/x_cknn_*<tag>)
  ("-" stands for the empty tag)   -> data/nn/<out prefix>_vote/<set>.npy and data/nn/<out prefix>_item/<set>.npy
"""
import os
import sys
from pathlib import Path

import numpy as np

from dc.common import DATA, FEATS, log

X = Path(os.environ["DC_EXPLORE"]) / "nn"
out, tags = sys.argv[1], ["" if t == "-" else t for t in sys.argv[2:]]
for s in ("rr_train", "dev", "dev_uniform", "holdout", "test"):
    ptr = np.load(FEATS / "v8" / f"{s}.keys.npz")["ptr"]
    nq = len(ptr) - 1
    r = np.repeat(np.arange(nq), np.diff(ptr))
    cnt = np.maximum(np.diff(ptr), 1)
    vote = np.zeros(ptr[-1], np.float64)
    item = np.zeros(ptr[-1], np.float64)
    for t in tags:
        vote += np.load(X / f"x_cknn_vote{t}" / f"{s}.npy")
        v = np.nan_to_num(np.load(X / f"x_cknn_item{t}" / f"{s}.npy").astype(np.float64))
        mean = np.bincount(r, weights=v, minlength=nq) / cnt
        sd = np.sqrt(np.bincount(r, weights=(v - mean[r]) ** 2, minlength=nq) / cnt) + 1e-9
        item += (v - mean[r]) / sd[r]
    for name, a in (("vote", vote), ("item", item)):
        d = DATA / "nn" / f"{out}_{name}"
        d.mkdir(parents=True, exist_ok=True)
        np.save(d / f"{s}.npy", (a / len(tags)).astype(np.float32))
    log(f"[{out}] {s}: {len(tags)} encoders averaged, {ptr[-1]:,} rows")
