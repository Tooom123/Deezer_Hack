"""Re-ranker features v6 = v5 + the 20 prefix-alignment pair features of dc.pairfeats_prefix (Devin, branch devin/cfprefix).

  uv run python -m dc.feats6 [sets...]        env: DC_PROCS (5)
"""
import os
import sys

import numpy as np

from dc.common import FEATS, Base, Queries, log, mode_of
from dc.feats5 import FEATURES as F5
from dc.pairfeats_prefix import FEATURES as PF
from dc.pairfeats_prefix import alignment_features

FEATURES = F5 + PF


def build(set_name):
    X5 = np.load(FEATS / "v5" / f"{set_name}.X.npy", mmap_mode="r")
    k = dict(np.load(FEATS / "v5" / f"{set_name}.keys.npz"))
    q = Queries(set_name)
    cols = alignment_features(Base(mode_of(set_name)), q, k["ptr"], k["tid"], procs=int(os.environ.get("DC_PROCS", 5)))
    d = FEATS / "v6"
    d.mkdir(parents=True, exist_ok=True)
    R, n5 = X5.shape
    out = np.lib.format.open_memmap(d / f"{set_name}.X.npy", mode="w+", dtype=np.float32, shape=(R, len(FEATURES)))
    for j in range(0, R, 2_000_000):
        out[j:j + 2_000_000, :n5] = X5[j:j + 2_000_000]
        for c, name in enumerate(PF):
            out[j:j + 2_000_000, n5 + c] = cols[name][j:j + 2_000_000]
    out.flush()
    np.savez(d / f"{set_name}.keys.npz", **k)
    log(f"[v6] {set_name}: {len(k['ptr']) - 1:,} queries, {R:,} rows, {len(FEATURES)} features")


if __name__ == "__main__":
    for s in sys.argv[1:]:
        build(s)
