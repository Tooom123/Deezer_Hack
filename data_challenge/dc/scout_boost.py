"""Album / artist completion boost (scout): when the visible tracks are concentrated on one album (or artist), move the
candidates of that album (artist) up by `shift` positions in the model order. Diagnostic + grid on dev, check on
dev_uniform; candidate rows only (keys labels). Holdout / test truth never read.
  python -m dc.scout_boost <preds model> [--ver v8]
"""
import sys

import numpy as np

from dc.common import CW, DATA, FEATS, SCEN_NAMES, W, Queries, hm, load_hidden, log, paired_bootstrap

model = sys.argv[1]
ver = sys.argv[sys.argv.index("--ver") + 1] if "--ver" in sys.argv else "v8"
meta = {k: np.load(DATA / "meta" / f"{k}.npy", mmap_mode="r") for k in ("album", "artist")}


def frac_rows(q, ptr, tid, key):
    """Share of the visible tracks that share the candidate's key (-1 keys never match)."""
    st = q.seed_tid
    ns = q.n_seeds()
    sp = np.r_[0, np.cumsum(ns)]
    out = np.zeros(len(tid), np.float32)
    kc = np.asarray(key[tid]).astype(np.int64)
    ks = np.asarray(key[st]).astype(np.int64)
    for i in range(q.n):
        if ns[i] == 0:
            continue
        a, b = ptr[i], ptr[i + 1]
        u, c = np.unique(ks[sp[i]:sp[i + 1]], return_counts=True)
        c = c[u >= 0]
        u = u[u >= 0]
        if len(u) == 0:
            continue
        j = np.searchsorted(u, kc[a:b])
        j = np.clip(j, 0, len(u) - 1)
        out[a:b] = np.where(u[j] == kc[a:b], c[j] / ns[i], 0)
    return out


def metr(ptr, qi, label, nh, key):
    o = np.lexsort((key, qi))
    pos = np.arange(len(o)) - ptr[qi[o]]
    top = pos < 50
    hit = label[o][top]
    nq = len(ptr) - 1
    dcg = np.bincount(qi[o][top], weights=hit * W[pos[top]], minlength=nq)
    found = np.bincount(qi[o][top], weights=hit, minlength=nq)
    return dcg / CW[np.minimum(nh, 50)], found / nh


GRID = [(kind, t, sh) for kind in ("album", "artist") for t in (0.3, 0.5, 0.7, 0.9) for sh in (5, 20, 60, 1000)]
res = {}
for s in ("dev", "dev_uniform"):
    k = np.load(FEATS / ver / f"{s}.keys.npz")
    ptr, tid, label = k["ptr"].astype(np.int64), k["tid"], k["label"].astype(np.float64)
    q = Queries(s)
    qi = np.repeat(np.arange(q.n), np.diff(ptr))
    hp, _ = load_hidden(q)
    nh = np.maximum(np.diff(hp), 1)
    x = np.nan_to_num(np.load(DATA / "preds" / model / f"{s}.npy").astype(np.float64), nan=-1e30)
    o = np.lexsort((-x, qi))
    pos = np.empty(len(x))
    pos[o] = np.arange(len(x)) - ptr[qi[o]]
    base = metr(ptr, qi, label, nh, pos)
    res[(s, "base")] = base
    log(f"[{s}] {model}: {hm(base[0].mean(), base[1].mean()):.4f}")
    fr = {kind: frac_rows(q, ptr, tid, meta[kind]) for kind in ("album", "artist")}
    for kind, f in fr.items():
        for t in (0.3, 0.5, 0.7, 0.9):
            m = f >= t
            if m.any():
                log(f"   {kind} share >= {t}: {m.mean():.4f} of rows, label rate {label[m].mean():.3f} (others {label[~m].mean():.3f}), "
                    f"{(pos[m] < 50).mean():.3f} already in the top 50, label rate of those outside {label[m & (pos >= 50)].mean() if (m & (pos >= 50)).any() else 0:.3f}")
    for g in GRID:
        kind, t, sh = g
        newpos = np.where(fr[kind] >= t, pos - sh - 0.5, pos)
        res[(s, g)] = metr(ptr, qi, label, nh, newpos)
    res[(s, "scen")] = q.scen
f = lambda v: hm(v[0].mean(), v[1].mean())    # noqa: E731
rank = sorted(GRID, key=lambda g: -f(res[("dev", g)]))
for g in rank[:10]:
    log(f"   {g}: dev {f(res[('dev', g)]):.4f} · dev_uniform {f(res[('dev_uniform', g)]):.4f}")
b = rank[0]
for s in ("dev", "dev_uniform"):
    o_, lo, hi, p = paired_bootstrap(res[(s, "base")], res[(s, b)], res[(s, "scen")])
    log(f"[{s}] best {b} vs model: {o_:+.4f} [{lo:+.4f}, {hi:+.4f}] P(>0) {p:.2f}")
log("SC_BOOST DONE")
