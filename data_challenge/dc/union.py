"""Union of candidate generators by quotas, scored by reciprocal-rank fusion (sum of w / (k + rank)).

  uv run python -m dc.union <out name> knn_ref:500 knn_next:150 [--sets ...]
Each generator contributes its top-N (its quota); duplicates are merged. Output follows the candidate contract.
"""
import argparse

import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq

from dc.common import ALL_SETS, CANDS, KEY, Queries, load_cands, log

ap = argparse.ArgumentParser()
ap.add_argument("name")
ap.add_argument("gens", nargs="+", help="gen:quota[:weight]")
ap.add_argument("--k", type=float, default=60.0)
ap.add_argument("--sets", nargs="*", default=list(ALL_SETS))
a = ap.parse_args()
specs = [(g.split(":")[0], int(g.split(":")[1]), float(g.split(":")[2]) if g.count(":") > 1 else 1.0) for g in a.gens]
(CANDS / a.name).mkdir(parents=True, exist_ok=True)
for s in a.sets:
    q = Queries(s)
    keys, vals = [], []
    for g, n, w in specs:
        ptr, tid, _ = load_cands(g, q, n=n)
        r = np.repeat(np.arange(q.n), np.diff(ptr))
        rank = np.arange(len(tid)) - ptr[r]
        keys.append(r.astype(np.int64) * KEY + tid); vals.append(w / (a.k + rank))
    keys, vals = np.concatenate(keys), np.concatenate(vals)
    u, inv = np.unique(keys, return_inverse=True)
    sc = np.bincount(inv, weights=vals).astype(np.float32)
    qi, tid = u // KEY, (u % KEY).astype(np.int32)
    o = np.lexsort((tid, -sc, qi))
    pq.write_table(pa.table({"qid": q.qid[qi[o]], "tid": tid[o], "score": sc[o]}), CANDS / a.name / f"{s}.parquet", compression="zstd")
    log(f"[{a.name}] {s}: {len(u) / q.n:.0f} candidates per query")
