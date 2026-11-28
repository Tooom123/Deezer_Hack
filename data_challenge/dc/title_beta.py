"""Title-only scenario: re-score the exact-title counts by count / freq^beta (popularity debiasing), on dev.

  uv run python -m dc.title_beta            prints score per beta for title_only, on dev and dev_uniform
"""
import numpy as np

from dc.common import SCEN_ID, Base, Queries, hm, load_cands, load_hidden, per_query

base = Base("val")
freq = base.freq.astype(np.float64)
for s in ("dev", "dev_uniform"):
    q = Queries(s)
    hptr, htid = load_hidden(q)
    ptr, tid, score = load_cands("title_exact", q)
    m = q.scen == SCEN_ID["title_only"]
    idx = np.where(m)[0]
    for beta in (0.0, -0.05, -0.1, -0.2, -0.3):
        tops_t, tops_p = [], [0]
        hp, ht = [0], []
        for i in idx:
            t, sc = tid[ptr[i]:ptr[i + 1]], score[ptr[i]:ptr[i + 1]].astype(np.float64)
            new = sc / np.maximum(freq[t], 1) ** beta
            o = np.lexsort((t, -new))[:50]
            tops_t.append(t[o]); tops_p.append(tops_p[-1] + len(o))
            h = htid[hptr[i]:hptr[i + 1]]
            ht.append(h); hp.append(hp[-1] + len(h))
        nd, rc = per_query(np.asarray(tops_p), np.concatenate(tops_t), np.asarray(hp), np.concatenate(ht))
        print(f"[{s}] title_only beta={beta:4.2f}  score {hm(nd.mean(), rc.mean()):.4f}  ndcg {nd.mean():.4f}  recall {rc.mean():.4f}  (n={len(idx)})", flush=True)
