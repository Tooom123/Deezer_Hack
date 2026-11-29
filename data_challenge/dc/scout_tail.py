"""Head / tail final choice (scout): positions 1..k from model A (NDCG-oriented), positions k+1..50 from a tail
order = (1-w) * posA + w * posB among the remaining rows (B = recall-oriented, e.g. a binary-objective model).
Recall is worth ~2x NDCG in the harmonic mean (dHM/dR = 2N^2/(N+R)^2, dHM/dN = 2R^2/(N+R)^2), and only the SET of
50 drives recall: the tail is where a recall-oriented order can buy recall at a small NDCG cost.
Grid on dev, check on dev_uniform; candidate rows only (labels of keys). Holdout / test truth never read.
  python -m dc.scout_tail A B [B2 ...] [--ver v8] [--write out k w B]
"""
import argparse

import numpy as np

from dc.common import CW, DATA, FEATS, SCEN_NAMES, W, Queries, hm, load_hidden, log, paired_bootstrap


def pos_of(x, ptr, qi):
    v = np.where(np.isnan(x), -np.inf, x)
    o = np.lexsort((-v, qi))
    p = np.empty(len(x), np.float64)
    p[o] = np.arange(len(x)) - ptr[qi[o]]
    return p


def load(ver, s, models, lab=True):
    k = np.load(FEATS / ver / f"{s}.keys.npz")
    ptr = k["ptr"].astype(np.int64)
    q = Queries(s)
    qi = np.repeat(np.arange(q.n), np.diff(ptr))
    P = {m: pos_of(np.load(DATA / "preds" / m / f"{s}.npy").astype(np.float64), ptr, qi) for m in models}
    d = dict(ptr=ptr, qi=qi, P=P, q=q, scen=q.scen)
    if lab:
        hp, _ = load_hidden(q)
        d["nh"] = np.maximum(np.diff(hp), 1)
        d["label"] = k["label"].astype(np.float64)
    return d


def order_key(d, A, B, k, w):
    pa, pb = d["P"][A], d["P"][B]
    tail = (1 - w) * pa + w * pb
    return np.where(pa < k, pa - 1e9, tail)          # lower = better


def metr(d, key):
    ptr, qi = d["ptr"], d["qi"]
    o = np.lexsort((key, qi))
    pos = np.arange(len(o)) - ptr[qi[o]]
    top = pos < 50
    hit = d["label"][o][top]
    nq = len(ptr) - 1
    dcg = np.bincount(qi[o][top], weights=hit * W[pos[top]], minlength=nq)
    found = np.bincount(qi[o][top], weights=hit, minlength=nq)
    return dcg / CW[np.minimum(d["nh"], 50)], found / d["nh"]


ap = argparse.ArgumentParser()
ap.add_argument("A")
ap.add_argument("B", nargs="+")
ap.add_argument("--ver", default="v8")
a = ap.parse_args()
grid = [(B, k, w) for B in a.B for k in (0, 10, 20, 30, 40) for w in (0.25, 0.5, 0.75, 1.0)]
data = {s: load(a.ver, s, [a.A] + a.B) for s in ("dev", "dev_uniform")}
res = {}
for s, d in data.items():
    base = metr(d, d["P"][a.A])
    res[(s, "A")] = base
    log(f"[{s}] A={a.A} alone: {hm(base[0].mean(), base[1].mean()):.4f} (ndcg {base[0].mean():.4f}, recall {base[1].mean():.4f})")
    for g in grid:
        res[(s, g)] = metr(d, order_key(d, a.A, *g))
f = lambda v: hm(v[0].mean(), v[1].mean())     # noqa: E731
rank = sorted(grid, key=lambda g: -f(res[("dev", g)]))
for g in rank[:12]:
    dv, du = res[("dev", g)], res[("dev_uniform", g)]
    log(f"   B={g[0]} k={g[1]} w={g[2]}: dev {f(dv):.4f} (n {dv[0].mean():.4f} r {dv[1].mean():.4f}) · "
        f"dev_uniform {f(du):.4f} (n {du[0].mean():.4f} r {du[1].mean():.4f})")
best = rank[0]
for s in ("dev", "dev_uniform"):
    o, lo, hi, p = paired_bootstrap(res[(s, "A")], res[(s, best)], data[s]["scen"])
    log(f"[{s}] best {best} vs A: {o:+.4f} [{lo:+.4f}, {hi:+.4f}] P(>0) {p:.2f}")
    for sn in np.unique(data[s]["scen"]):
        m = data[s]["scen"] == sn
        x, y = res[(s, "A")], res[(s, best)]
        log(f"      {SCEN_NAMES[sn]:13s} A {hm(x[0][m].mean(), x[1][m].mean()):.4f} -> {hm(y[0][m].mean(), y[1][m].mean()):.4f}")
log("SC_TAIL DONE")
