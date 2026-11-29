"""S5: score alone of nn/s5_t1 on the « titre + 1 » queries of dev / dev_uniform (top 50 of the v8 rows by the score)."""
import numpy as np

from dc.common import DATA, FEATS, Queries, hm, load_hidden, log, per_query

for s in ("dev", "dev_uniform"):
    q = Queries(s)
    hp, ht = load_hidden(q)
    k = np.load(FEATS / "v8" / f"{s}.keys.npz")
    ptr, tid = k["ptr"], k["tid"]
    sc = np.load(DATA / "nn" / "s5_t1" / f"{s}.npy")
    idx = np.flatnonzero(q.scen == 1)
    tops, hh = [], []
    for i in idx:
        a, e = ptr[i], ptr[i + 1]
        v = np.nan_to_num(sc[a:e], nan=-1e9)
        o = np.lexsort((tid[a:e], -v))[:50]
        tops.append(tid[a:e][o]); hh.append(ht[hp[i]:hp[i + 1]])
    tp = np.concatenate([[0], np.cumsum([len(x) for x in tops])])
    hq = np.concatenate([[0], np.cumsum([len(x) for x in hh])])
    nd, rc = per_query(tp, np.concatenate(tops), hq, np.concatenate(hh))
    cov = np.mean([np.isfinite(sc[ptr[i]:ptr[i + 1]]).mean() for i in idx])
    log(f"[s5_t1eval] {s} title+1 ({len(idx)} q): s5_t1 alone {hm(nd.mean(), rc.mean()):.4f} (ndcg {nd.mean():.4f}, recall {rc.mean():.4f}), "
        f"share of v8 rows scored {cov:.2f}")
