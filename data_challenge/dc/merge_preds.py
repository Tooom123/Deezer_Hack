"""One model per scenario: take, for every row, the prediction of the model trained for the row's scenario.

  python -m dc.merge_preds <out> --ver v9a --default m_lgb_v9a --scen 1:m_s1 2:m_s2 3:m_s3 4:m_s4 5:m_s5 [--sets ...]
  -> data/preds/<out>/<set>.npy   (then `dc.ens <run> --ver <ver> --models <out>:1` turns it into a run)
Scenarios without a dedicated model keep the default model. Scores are only compared inside a query, and a query has
one scenario, so mixing models across queries is safe.
"""
import argparse

import numpy as np

from dc.common import DATA, FEATS, Queries, log

ap = argparse.ArgumentParser()
ap.add_argument("name")
ap.add_argument("--ver", required=True)
ap.add_argument("--default", required=True)
ap.add_argument("--scen", nargs="+", required=True, help="scenario id:model")
ap.add_argument("--sets", nargs="*", default=["dev", "dev_uniform", "holdout", "test"])
a = ap.parse_args()
(DATA / "preds" / a.name).mkdir(parents=True, exist_ok=True)
for s in a.sets:
    q = Queries(s)
    ptr = np.load(FEATS / a.ver / f"{s}.keys.npz")["ptr"]
    rs = np.repeat(q.scen, np.diff(ptr))
    out = np.load(DATA / "preds" / a.default / f"{s}.npy").copy()
    for spec in a.scen:
        i, m = spec.split(":")
        p = np.load(DATA / "preds" / m / f"{s}.npy")
        out[rs == int(i)] = p[rs == int(i)]
    np.save(DATA / "preds" / a.name / f"{s}.npy", out)
    log(f"[{a.name}] {s}: {len(out):,} rows")
