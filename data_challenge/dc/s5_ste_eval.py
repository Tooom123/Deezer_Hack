"""S5: top-50 of the embedding-title vote alone on rr_train (genuine title-only, qid % 5 == 0) and dev, for a given
encoder (env STE_MODEL), to pick the encoder.   STE_MODEL=... python -m dc.s5_ste_eval
"""
import numpy as np

from dc import s5_ste
from dc.common import Queries, hm, load_hidden, log, per_query

VARS = [(30, 0.03, 0.5), (10, 0.01, 0.0), (100, 0.03, 0.0), (30, 0.01, 0.5)]
for s in ("rr_train", "dev", "dev_uniform"):
    q = Queries(s)
    idx = np.flatnonzero(q.scen == 0)
    if s == "rr_train":
        idx = idx[q.qid[idx] % 5 == 0]
    titles = [q.titles[i] for i in idx]
    L = s5_ste.ste_lists("val", titles, VARS)
    hp, ht = load_hidden(q)
    hl = hp[idx + 1] - hp[idx]
    hptr = np.concatenate([[0], np.cumsum(hl)])
    hflat = np.concatenate([ht[hp[i]:hp[i + 1]] for i in idx])
    for v, var in enumerate(VARS):
        tops = []
        for t in titles:
            c, d = L[t or ""][v]
            tops.append(c[np.lexsort((c, -d))][:50])
        ptr = np.concatenate([[0], np.cumsum([len(x) for x in tops])])
        nd, rc = per_query(ptr, np.concatenate(tops), hptr, hflat)
        log(f"[s5_ste_eval] {s5_ste.MODEL} {s} {var}: {hm(nd.mean(), rc.mean()):.4f}")
