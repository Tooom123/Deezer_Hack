"""S2: carry per-row scores from another candidate tree onto this tree's v8 rows, matched by (qid, tid).

  python -m dc.s2_map <src dir> <out name> [--sets ...]
<src dir> holds <set>.npy (scores on the source tree's v8 rows) and <set>.keys.npz (the source tree's v8 keys).
Rows of this tree absent from the source get a score below every matched row of their query (so a rank average
puts them last for that model). -> data/preds/<out name>/<set>.npy
"""
import argparse
from pathlib import Path

import numpy as np

from dc.common import DATA, FEATS, log

ap = argparse.ArgumentParser()
ap.add_argument("src")
ap.add_argument("out")
ap.add_argument("--nan", action="store_true", help="leave unmatched rows NaN (for dc.s2_mix) instead of a low score")
ap.add_argument("--sets", nargs="*", default=["dev", "dev_uniform", "holdout", "test"])
a = ap.parse_args()
src = Path(a.src)
d = DATA / "preds" / a.out
d.mkdir(parents=True, exist_ok=True)
for s in a.sets:
    ks = np.load(src / f"{s}.keys.npz")
    ps = np.load(src / f"{s}.npy").astype(np.float64)
    kd = np.load(FEATS / "v8" / f"{s}.keys.npz")
    key_s = ks["qid"].astype(np.int64)[np.repeat(np.arange(len(ks["ptr"]) - 1), np.diff(ks["ptr"]))] if len(ks["qid"]) != len(ks["tid"]) else ks["qid"].astype(np.int64)
    key_d = kd["qid"].astype(np.int64)[np.repeat(np.arange(len(kd["ptr"]) - 1), np.diff(kd["ptr"]))] if len(kd["qid"]) != len(kd["tid"]) else kd["qid"].astype(np.int64)
    ks_ = key_s * (1 << 24) + ks["tid"].astype(np.int64)
    kd_ = key_d * (1 << 24) + kd["tid"].astype(np.int64)
    o = np.argsort(ks_)
    pos = np.clip(np.searchsorted(ks_[o], kd_), 0, len(o) - 1)
    hit = ks_[o][pos] == kd_
    out = np.full(len(kd_), np.nan)
    out[hit] = ps[o][pos[hit]]
    lo = np.nanmin(ps) - 1.0
    out[~hit] = np.nan if a.nan else lo
    np.save(d / f"{s}.npy", out.astype(np.float32))
    log(f"[{a.out}] {s}: {hit.mean():.1%} of this tree's rows matched, {hit.sum() / len(ks_):.1%} of the source rows")
