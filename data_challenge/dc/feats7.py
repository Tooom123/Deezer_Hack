"""Re-ranker features v7 = v6 + score / rank / relative score of extra generators (default: cf, knn_K1000_a2).

  uv run python -m dc.feats7 [sets...]        env: GENS7 (cf,knn_K1000_a2)
"""
import os
import sys

import numpy as np

from dc.common import FEATS, Queries, log
from dc.feats3 import lookup
from dc.feats6 import FEATURES as F6

GENS = os.environ.get("GENS7", "cf,knn_K1000_a2").split(",")
FEATURES = F6 + [f"{g}_{c}" for g in GENS for c in ("score", "rank", "rel")]


def build(set_name):
    X6 = np.load(FEATS / "v6" / f"{set_name}.X.npy", mmap_mode="r")
    k = dict(np.load(FEATS / "v6" / f"{set_name}.keys.npz"))
    q = Queries(set_name)
    cols = []
    for g in GENS:
        cols.extend(lookup(q, k["ptr"], k["tid"], g))
    d = FEATS / "v7"
    d.mkdir(parents=True, exist_ok=True)
    R, n6 = X6.shape
    out = np.lib.format.open_memmap(d / f"{set_name}.X.npy", mode="w+", dtype=np.float32, shape=(R, len(FEATURES)))
    for j in range(0, R, 2_000_000):
        out[j:j + 2_000_000, :n6] = X6[j:j + 2_000_000]
        out[j:j + 2_000_000, n6:] = np.stack([c[j:j + 2_000_000] for c in cols], 1)
    out.flush()
    np.savez(d / f"{set_name}.keys.npz", **k)
    log(f"[v7] {set_name}: {R:,} rows, {len(FEATURES)} features "
        f"(found: {', '.join(f'{g} {np.mean(cols[3 * i] > 0):.2f}' for i, g in enumerate(GENS))})")


if __name__ == "__main__":
    for s in sys.argv[1:]:
        build(s)
