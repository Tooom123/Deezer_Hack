"""S5 secondary: « titre + 1 » (scen 1) on dev — does the union of the v8 candidates (500, knn_ref) and the title
candidates of dc.s5_title3 (features written with S5_SCEN=1 S5_FDIR=feats3_t1) raise the recall ceiling?
  python -m dc.s5_t1ceil
"""
import numpy as np

from dc.common import FEATS, KEY, Queries, load_hidden, log
from dc.s5_title3 import FEATS as F3, S5

q = Queries("dev")
hp, ht = load_hidden(q)
k = np.load(FEATS / "v8" / "dev.keys.npz")
vptr, vtid = k["ptr"], k["tid"]
z = np.load(S5 / "feats3_t1" / "dev.npz")
qi, ptr, tid, X = z["qi"], z["ptr"], z["tid"], z["X"]
rk = {f: X[:, F3.index(f)] for f in ("rk_tb", "rk_ste", "rk_prf", "rk_p0")}
mr = np.min(np.stack(list(rk.values())), 0)
res = {}
for N in (0, 50, 100, 200, 500):
    out = []
    for j, i in enumerate(qi):
        h = ht[hp[i]:hp[i + 1]]
        seeds = q.seeds(i)
        v = vtid[vptr[i]:vptr[i + 1]]
        a, e = ptr[j], ptr[j + 1]
        t = tid[a:e][mr[a:e] < N] if N else np.zeros(0, np.int32)
        u = np.setdiff1d(np.union1d(v, t), seeds)
        out.append((min(50, np.isin(h, u).sum()) / max(len(h), 1), len(u)))
    out = np.asarray(out)
    log(f"[s5_t1] dev title+1 ({len(qi)} q): v8 500 ∪ title min-rank < {N}: ceiling {out[:, 0].mean():.4f}, {out[:, 1].mean():.0f} cand/query")
