"""S5 probe: title-only scenario facts (sizes of the targets per scenario, title coverage)."""
import numpy as np

from dc.common import CANDS, RUNS, Base, Queries, load_hidden, log
from dc.title_tok import toks

for s in ["rr_train", "dev"]:
    q = Queries(s)
    hp, ht = load_hidden(q)
    nh = np.diff(hp)
    ns = q.n_seeds()
    for c in range(6):
        m = q.scen == c
        if m.any():
            tot = nh[m] + ns[m]
            log(f"{s} scen {c}: n={m.sum()} titled={np.mean([q.titles[i] is not None for i in np.where(m)[0]]):.2f} "
                f"hidden med {np.median(nh[m]):.0f} mean {nh[m].mean():.1f} | total len med {np.median(tot):.0f} mean {tot.mean():.1f} "
                f"p10 {np.percentile(tot, 10):.0f} p90 {np.percentile(tot, 90):.0f}")
b = Base("val")
tr = b.title_rows()
log(f"base val: {b.n_rows:,} rows, {len(tr):,} distinct raw titles, titled rows {sum(len(v) for v in tr.values()):,}")
norm = {}
for t, r in tr.items():
    k = " ".join(toks(t))
    norm[k] = norm.get(k, 0) + len(r)
log(f"distinct normalized titles {len(norm):,}")
q = Queries("dev")
idx = np.where(q.scen == 0)[0]
raw = np.mean([q.titles[i] in tr for i in idx])
nrm = np.mean([" ".join(toks(q.titles[i])) in norm for i in idx])
log(f"dev title_only: raw exact hit {raw:.3f}, normalized hit {nrm:.3f}")
log("examples:", [q.titles[i] for i in idx[:40]])
for p in [CANDS / "x_title_backoff", RUNS / "tb_v0", RUNS / "f20", CANDS / "knn_ref"]:
    log(p, sorted(x.name for x in p.glob("*")) if p.exists() else "MISSING")
