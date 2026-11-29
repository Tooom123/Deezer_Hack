"""« Titre seul »: reciprocal-rank fusion of the run tb_v2 (S5's re-ranker, top 50) with the scout title generators
ste / ste2 (data/nn_title/<g>/<set>.npz, top 500).  score(t) = 1/(K + r_tb) + a/(K + r_ste) + b/(K + r_ste2).
(K, a, b) chosen on the scenario-0 queries of dev, checked on those of dev_uniform; holdout truth never read.
  python -m dc.scout_tbfuse [out]   -> runs/<out>/<set>.parquet (title_only fused, other queries copied from tb_v2)
"""
import itertools
import sys

import numpy as np

from dc.common import DATA, Queries, hm, load_hidden, load_run, log, paired_bootstrap, per_query, write_run

OUT = sys.argv[1] if len(sys.argv) > 1 else "tb_v2s"
GRID = [(k, a, b) for k in (5, 20, 60) for a in (0, .1, .2, .35, .5, .75, 1) for b in (0, .1, .2, .35, .5)]


def load(s):
    q = Queries(s)
    idx = np.flatnonzero(q.scen == 0)
    ptr, tid = load_run("tb_v2", q)
    tb = [tid[ptr[i]:ptr[i + 1]] for i in idx]
    g = {}
    for name in ("ste", "ste2"):
        z = np.load(DATA / "nn_title" / name / f"{s}.npz")
        pos = {int(x): j for j, x in enumerate(z["qid"])}
        g[name] = [z["tid"][pos[int(q.qid[i])]] for i in idx]
    return q, idx, ptr, tid, tb, g


def fuse(tb, g, k, a, b):
    out = []
    for n in range(len(tb)):
        sc = {}
        for lst, w in ((tb[n], 1.0), (g["ste"][n], a), (g["ste2"][n], b)):
            if w == 0:
                continue
            for r, t in enumerate(lst[lst >= 0][:200]):
                sc[int(t)] = sc.get(int(t), 0.0) + w / (k + r + 1)
        o = sorted(sc.items(), key=lambda x: (-x[1], x[0]))[:50]
        out.append(np.array([t for t, _ in o], np.int32))
    return out


def metr(q, idx, tops):
    hp, ht = load_hidden(q)
    lens = np.array([len(t) for t in tops])
    ptr = np.r_[0, np.cumsum(lens)]
    hl = hp[idx + 1] - hp[idx]
    return per_query(ptr, np.concatenate(tops), np.r_[0, np.cumsum(hl)], np.concatenate([ht[hp[i]:hp[i + 1]] for i in idx]))


sets = {s: load(s) for s in ("dev", "dev_uniform")}
res = {}
for s in ("dev", "dev_uniform"):
    q, idx, _, _, tb, g = sets[s]
    for p in GRID:
        if p[1] == 0 and p[2] == 0 and p[0] != 5:
            continue
        nd, rc = metr(q, idx, fuse(tb, g, *p))
        res[(s, p)] = (nd, rc)
sc = {k: hm(v[0].mean(), v[1].mean()) for k, v in res.items()}
base = (5, 0, 0)
best = max((p for (s, p) in sc if s == "dev"), key=lambda p: sc[("dev", p)])
log(f"tb_v2 alone: dev {sc[('dev', base)]:.4f} · dev_uniform {sc[('dev_uniform', base)]:.4f}")
for p in sorted({p for (s, p) in sc}, key=lambda p: -sc[("dev", p)])[:8]:
    log(f"   K={p[0]} a(ste)={p[1]} b(ste2)={p[2]}: dev {sc[('dev', p)]:.4f} · dev_uniform {sc[('dev_uniform', p)]:.4f}")
for s in ("dev", "dev_uniform"):
    o, lo, hi, pr = paired_bootstrap(res[(s, base)], res[(s, best)], np.zeros(len(res[(s, base)][0]), int))
    log(f"[{s}] chosen {best} vs tb_v2 on title_only: {o:+.4f} [{lo:+.4f}, {hi:+.4f}] P(>0) {pr:.2f}")
d_ok = sc[("dev", best)] > sc[("dev", base)] and sc[("dev_uniform", best)] > sc[("dev_uniform", base)]
log(f"chosen {best}; same sign on dev_uniform: {d_ok}")
for s in ("dev", "dev_uniform", "holdout", "test"):
    q, idx, ptr, tid, tb, g = sets[s] if s in sets else load(s)
    new = fuse(tb, g, *best)
    tops = [tid[ptr[i]:ptr[i + 1]] for i in range(q.n)]
    for n, i in enumerate(idx):
        tops[i] = new[n]
    write_run(OUT, q, tops)
    log(f"[{OUT}] {s}: {len(idx)} title_only queries fused, {sum(len(t) == 50 for t in new)} with 50 tracks")
log("SC_TBFUSE DONE")
