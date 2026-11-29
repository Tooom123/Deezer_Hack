"""Sanity check of a finalist: overlap of its top 50 with the previous finalist, per set and per scenario.

A finalist built through a new path (another candidate tree, a row mapping) is confirmed on dev and holdout, but its
test rows go through that path separately. If the test overlap with the previous finalist is far below the dev and
holdout overlaps, the test predictions are suspect whatever the validation says.

  python scripts/run_overlap.py <run> <previous run>        (laptop, reads data/runs/<run>/<set>.parquet; no truth read)
"""
import sys

import numpy as np

from dc.common import SCEN_NAMES, Queries, load_run

a, b = sys.argv[1], sys.argv[2]
for s in ("dev", "dev_uniform", "holdout", "test"):
    q = Queries(s)
    pa, ta = load_run(a, q)
    pb, tb = load_run(b, q)
    ov = np.array([len(np.intersect1d(ta[pa[i]:pa[i + 1]], tb[pb[i]:pb[i + 1]])) / 50 for i in range(q.n)])
    n = np.diff(pa)
    line = f"{s:12s} top-50 overlap {a} / {b}: {ov.mean():.4f} · lists of 50: {(n == 50).mean():.4f}"
    line += " · " + ", ".join(f"{SCEN_NAMES[c]} {ov[q.scen == c].mean():.3f}" for c in sorted(set(q.scen.tolist())) if c < len(SCEN_NAMES))
    print(line)
