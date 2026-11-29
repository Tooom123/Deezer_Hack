"""Tracks that appear in a tree's candidate rows or visible tracks (all five sets): the only ones whose audio vector is
needed on the machines. Writes data/need_tids.npy (sorted int32).   python -m dc.need_tids
"""
import numpy as np

from dc.common import DATA, FEATS, Queries, log

parts = []
for s in ("rr_train", "dev", "dev_uniform", "holdout", "test"):
    parts.append(np.unique(np.load(FEATS / "v8" / f"{s}.keys.npz")["tid"]))
    parts.append(np.unique(Queries(s).seed_tid))
t = np.unique(np.concatenate(parts)).astype(np.int32)
np.save(DATA / "need_tids.npy", t)
log(f"{len(t):,} distinct tracks in the candidate rows and visible tracks")
