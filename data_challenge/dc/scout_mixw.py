"""Weights of the final rank-position mix (scout), chosen on `dev`, checked on `dev_uniform`.

Mix = the one of dc.s2_mix: per model, the within-query rank POSITION of each v8 row (0 = best; NaN rows unranked);
mixed position of a row = weighted mean of the positions given by the models that scored it (identical to s2_mix's
« a missing row takes the weighted mean position of the models that scored it »); output = -position.
(One difference: a row no model scored gets the last position instead of 0.)

Weights: grid on the simplex with step --step (0.25 -> 1:1:2 = 0.25/0.25/0.5 is on it), plus the --ref point.
  --by global : one weight vector, best harmonic mean NDCG@50 / Recall@50 on dev;
  --by scen   : one vector per scenario; --by class : per neighbourhood-richness class (dc.x_blend_class: round(
                q_max_overlap * n_seeds), bins <= 2, 3-4, 5-7, >= 8); --by scen_class : per (scenario, class).
  A cell picks the grid point maximising the linearised score wN * NDCG + wR * Recall summed over its dev queries
  (wN, wR at the best global point, so cell gains add up to the global harmonic mean); cells with fewer than --min-q
  dev queries fall back on the global weights.
Metric = dc.x_blend_class.metrics: top 50 of the mix among the candidate rows, labels of keys["label"], hidden counts
from load_hidden (dev, dev_uniform only). Holdout and test truth are never read.

Report: dev (in sample) and dev_uniform (check) for the reference weights (--ref, default 1 1 2 = f24 when three models,
else equal), the best global weights and the chosen weights, with paired bootstraps (stratified by scenario)
  chosen vs ref, chosen vs best global, best global vs ref,   and per scenario.

  python -m dc.scout_mixw <out> --models a b c [--by global|scen|class|scen_class] [--step 0.25] [--ref 1 1 2]
                          [--min-q 300] [--ver v8] [--sets dev dev_uniform holdout test]
  --fn rrf|log [--k 60]: average -1/(K+position) or log(1+position/K) instead of the position (default pos = s2_mix).
  -> preds/<out>/<set>.npy (float32, -mixed position, higher = better) for every set, and preds/<out>/weights.json
"""
import argparse
import itertools
import json
import time

import numpy as np

from dc.common import CW, DATA, FEATS, SCEN_NAMES, W, Queries, hm, load_hidden, log, paired_bootstrap
from dc.feats8 import FEATURES

BINS = ((0, 2, "<=2"), (3, 4, "3-4"), (5, 7, "5-7"), (8, 10 ** 9, ">=8"))


def positions(x, ptr, qi):
    ok = ~np.isnan(x)
    v = np.where(ok, x, -np.inf)
    o = np.lexsort((-v, qi))
    pos = np.empty(len(x), np.float32)
    pos[o] = np.arange(len(x)) - ptr[qi[o]]
    return np.where(ok, pos, 0.0).astype(np.float32), ok


FN, K = "pos", 60.0


def transform(pos):
    """Position -> value to average (lower = better): pos (s2_mix), rrf = -1/(K+pos), log = log(1 + pos/K)."""
    if FN == "rrf":
        return -1.0 / (K + pos)
    if FN == "log":
        return np.log1p(pos / K)
    return pos


def load_set(ver, s, models, labels):
    k = np.load(FEATS / ver / f"{s}.keys.npz")
    ptr = k["ptr"].astype(np.int64)
    q = Queries(s)
    assert len(ptr) - 1 == q.n and (k["qid"] == q.qid).all(), f"{s}: rows not aligned with the queries"
    qi = np.repeat(np.arange(q.n), np.diff(ptr))
    P = np.empty((len(qi), len(models)), np.float32)
    M = np.empty((len(qi), len(models)), np.float32)
    for j, m in enumerate(models):
        x = np.load(DATA / "preds" / m / f"{s}.npy").astype(np.float64)
        assert len(x) == len(qi), f"{m}/{s}: {len(x)} scores for {len(qi)} rows"
        pos, ok = positions(x, ptr, qi)
        P[:, j] = transform(pos)
        M[:, j] = ok
    PM = P * M
    log(f"   {s}: {q.n} queries, {len(qi):,} rows; rows without score per model {(1 - M.mean(0)).round(3).tolist()}, "
        f"by no model {(M.sum(1) == 0).mean():.4f}")
    X = np.load(FEATS / ver / f"{s}.X.npy", mmap_mode="r")
    has = np.diff(ptr) > 0
    mo = np.zeros(q.n)
    a = np.asarray(X[ptr[:-1][has]][:, [FEATURES.index("q_max_overlap"), FEATURES.index("n_seeds")]], np.float64)
    mo[has] = np.round(np.nan_to_num(a[:, 0]) * np.nan_to_num(a[:, 1]))
    cls = np.zeros(q.n, np.int64)
    for c, (lo, hi, _) in enumerate(BINS):
        cls[(mo >= lo) & (mo <= hi)] = c
    d = dict(ptr=ptr, q=q, qi=qi, PM=PM, M=M, cls=cls, scen=q.scen.astype(np.int64))
    if labels:
        hp, _ = load_hidden(q)
        d["nh"] = np.maximum(np.diff(hp), 1)
        d["label"] = k["label"].astype(np.float64)
    return d


def mix(d, wq):
    """-weighted mean position over the models that scored the row; wq = weights per query [nq, m]."""
    wr = wq[d["qi"]].astype(np.float32)
    num = (d["PM"] * wr).sum(1)
    den = (d["M"] * wr).sum(1)
    out = -num / np.maximum(den, 1e-12)
    out[den <= 0] = -1e9
    return out


def metrics(d, b):
    ptr, qi = d["ptr"], d["qi"]
    o = np.lexsort((-b, qi))
    pos = np.arange(len(o)) - ptr[qi[o]]
    top = pos < 50
    hit = d["label"][o][top]
    nq = len(ptr) - 1
    dcg = np.bincount(qi[o][top], weights=hit * W[pos[top]], minlength=nq)
    found = np.bincount(qi[o][top], weights=hit, minlength=nq)
    return dcg / CW[np.minimum(d["nh"], 50)], found / d["nh"]


def cell_keys(d, by):
    s, c = d["scen"], d["cls"]
    return {"global": np.zeros_like(s), "scen": s, "class": c, "scen_class": s * 10 + c}[by]


def cell_name(by, key):
    if by == "global":
        return "global"
    if by == "scen":
        return SCEN_NAMES[key]
    if by == "class":
        return f"class {BINS[key][2]}"
    return f"{SCEN_NAMES[key // 10]} x class {BINS[key % 10][2]}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--models", nargs="+", required=True)
    ap.add_argument("--by", default="global", choices=["global", "scen", "class", "scen_class"])
    ap.add_argument("--step", type=float, default=0.25)
    ap.add_argument("--ref", nargs="*", type=float)
    ap.add_argument("--min-q", type=int, default=300)
    ap.add_argument("--ver", default="v8")
    ap.add_argument("--fn", default="pos", choices=["pos", "rrf", "log"], help="pos = s2_mix (default)")
    ap.add_argument("--k", type=float, default=60.0, help="K of --fn rrf / log")
    ap.add_argument("--sets", nargs="*", default=["dev", "dev_uniform", "holdout", "test"])
    a = ap.parse_args()
    t0 = time.time()
    global FN, K
    FN, K = a.fn, a.k
    models, nm = a.models, len(a.models)
    ref = np.asarray(a.ref if a.ref else ([1, 1, 2] if nm == 3 else [1] * nm), np.float64)
    assert len(ref) == nm, "--ref needs one weight per model"
    ref /= ref.sum()
    n = int(round(1 / a.step))
    grid = [np.asarray(c + (n - sum(c),), np.float64) / n for c in itertools.product(range(n + 1), repeat=nm - 1) if sum(c) <= n]
    grid = [g for g in grid if g.sum() > 0]
    if not any(np.allclose(g, ref) for g in grid):
        grid.append(ref)
    log(f"[{a.out}] {nm} models {models}, by {a.by}, fn {FN}{'' if FN == 'pos' else f' K={K:g}'}, {len(grid)} grid points (step {a.step}), ref {ref.round(3).tolist()}")

    dev = load_set(a.ver, "dev", models, True)
    nq = dev["q"].n
    per = []
    for i, w in enumerate(grid):
        per.append(metrics(dev, mix(dev, np.broadcast_to(w, (nq, nm)))))
    glob = np.array([hm(nd.mean(), rc.mean()) for nd, rc in per])
    g = int(np.argmax(glob))
    N, R = per[g][0].mean(), per[g][1].mean()
    wN, wR = 2 * R * R / (N + R) ** 2, 2 * N * N / (N + R) ** 2
    lin = np.stack([wN * nd + wR * rc for nd, rc in per])          # [grid, query]
    jref = [i for i, w in enumerate(grid) if np.allclose(w, ref)][0]
    log(f"   dev: best global {dict(zip(models, grid[g].round(3).tolist()))} -> {glob[g]:.4f} (ndcg {N:.4f}, recall {R:.4f}); "
        f"ref {glob[jref]:.4f}")
    for j, m in enumerate(models):
        e = [i for i, w in enumerate(grid) if np.allclose(w, np.eye(nm)[j])]
        if e:
            log(f"      {m} alone: {glob[e[0]]:.4f}")
    top5 = np.argsort(-glob)[:5]
    log("      top 5 global: " + " | ".join(f"{grid[i].round(2).tolist()} {glob[i]:.4f}" for i in top5))

    keys = cell_keys(dev, a.by)
    table = {}
    for key in np.unique(keys):
        m = keys == key
        if a.by == "global" or m.sum() < a.min_q:
            table[int(key)] = grid[g]
            note = "global weights" + ("" if a.by == "global" else f" (fewer than {a.min_q} queries)")
        else:
            i = int(np.argmax(lin[:, m].sum(1)))
            table[int(key)] = grid[i]
            note = f"linearised gain vs global {(lin[i, m].sum() - lin[g, m].sum()) / nq:+.5f} (in sample)"
        log(f"   cell {cell_name(a.by, int(key)):28s} {m.sum():5d} dev queries: {dict(zip(models, table[int(key)].round(3).tolist()))}  {note}")

    def wq(d):
        k = cell_keys(d, a.by)
        return np.stack([table.get(int(x), grid[g]) for x in k])

    js = dict(models=models, by=a.by, fn=FN, k=K, step=a.step, ref=ref.tolist(), best_global=grid[g].tolist(),
              cells={cell_name(a.by, k): v.tolist() for k, v in table.items()}, scores={})
    outd = DATA / "preds" / a.out
    outd.mkdir(parents=True, exist_ok=True)
    for s in a.sets:
        lab = s in ("dev", "dev_uniform")
        d = dev if s == "dev" else load_set(a.ver, s, models, lab)
        b = mix(d, wq(d))
        np.save(outd / f"{s}.npy", b.astype(np.float32))
        if lab:
            nqs = d["q"].n
            r_ = metrics(d, mix(d, np.broadcast_to(ref, (nqs, nm))))
            gl = metrics(d, mix(d, np.broadcast_to(grid[g], (nqs, nm))))
            ch = metrics(d, b)
            sc = {k: hm(v[0].mean(), v[1].mean()) for k, v in (("ref", r_), ("global", gl), ("chosen", ch))}
            js["scores"][s] = sc
            tag = "in sample, optimistic" if s == "dev" else "CHECK, never used to choose"
            log(f"[{s}] ({tag}) ref {sc['ref']:.4f} · best global {sc['global']:.4f} · chosen ({a.by}) {sc['chosen']:.4f}")
            for nm_, x, y in (("chosen vs ref", r_, ch), ("chosen vs best global", gl, ch), ("best global vs ref", r_, gl)):
                o, lo, hi, p = paired_bootstrap(x, y, d["scen"])
                log(f"      {nm_:22s} {o:+.4f} [{lo:+.4f}, {hi:+.4f}]  P(>0) {p:.2f}")
                js["scores"][f"{s}/{nm_}"] = [round(o, 5), round(lo, 5), round(hi, 5)]
            for sn in np.unique(d["scen"]):
                mm = d["scen"] == sn
                f = lambda v: hm(v[0][mm].mean(), v[1][mm].mean())      # noqa: E731
                log(f"      {SCEN_NAMES[sn]:13s} {mm.sum():5d} q: ref {f(r_):.4f} · global {f(gl):.4f} · chosen {f(ch):.4f}")
        log(f"[{a.out}] {s}: {len(b):,} rows written")
    (outd / "weights.json").write_text(json.dumps(js, indent=1))
    log(f"[{a.out}] weights -> {outd / 'weights.json'} · SCOUT_MIXW DONE in {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
