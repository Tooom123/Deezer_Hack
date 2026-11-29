"""Blend of 2 or 3 rankers whose weights depend on the richness of the query's neighbourhood (explorer's module).

Each ranker is a score per v8 row (data/preds/<name>/<set>.npy). Scores become within-query percentile ranks
(dc.ens.pct_rank) and are averaged with weights chosen PER CLASS of queries:
  class = round(q_max_overlap * n_seeds) = max number of visible tracks shared with one base playlist,
          in 4 bins: <= 2, 3-4, 5-7, >= 8;  with --by class_scen, crossed with the scenario (cells with fewer than
          --min-q dev queries fall back on their class, then on the single global weight).
Weights are picked on `dev` over a grid (step --step on the simplex), maximising the linearised challenge score
  dH = wN * NDCG + wR * Recall, with wN = 2R^2/(N+R)^2 and wR = 2N^2/(N+R)^2 taken at the best single-weight blend,
so that the per-class choices add up to the global harmonic mean. The result is checked on `dev_uniform` (paired
bootstrap against the best single weight), and written for every set WITHOUT reading the truth of holdout or test:
  data/preds/<out>/<set>.npy   blended score per v8 row (higher = better), usable by dc.ens / dc.compose_run.

  python -m dc.x_blend_class <out> --models s2_ens m_lgb_v9u [third] [--by class|class_scen] [--step 0.1]
        [--ver v8] [--min-q 300] [--sets dev dev_uniform holdout test]
The metrics are computed on the candidate rows only (top 50 of the blend among the rows; no padding, « titre seul »
included as it is), which is enough to compare weights; score the final run with dc.harness as usual.
"""
import argparse
import itertools

import numpy as np

from dc.common import CW, DATA, FEATS, SCEN_NAMES, W, Queries, hm, load_hidden, log, paired_bootstrap
from dc.ens import pct_rank
from dc.feats8 import FEATURES

BINS = ((0, 2, "<= 2"), (3, 4, "3-4"), (5, 7, "5-7"), (8, 10 ** 9, ">= 8"))


def load_set(ver, s, models):
    k = np.load(FEATS / ver / f"{s}.keys.npz")
    ptr = k["ptr"]
    q = Queries(s)
    assert len(ptr) - 1 == q.n and (k["qid"] == q.qid).all(), f"{s}: rows not aligned with the queries"
    R = []
    for m in models:
        p = np.load(DATA / "preds" / m / f"{s}.npy")
        assert len(p) == len(k["tid"]), f"{m}/{s}: {len(p)} predictions for {len(k['tid'])} rows"
        R.append(pct_rank(p.astype(np.float64), ptr))
    X = np.load(FEATS / ver / f"{s}.X.npy", mmap_mode="r")
    first = np.minimum(ptr[:-1], len(X) - 1)
    has = np.diff(ptr) > 0
    mo = np.zeros(q.n)
    a = np.asarray(X[first[has]][:, [FEATURES.index("q_max_overlap"), FEATURES.index("n_seeds")]], np.float64)
    mo[has] = np.round(np.nan_to_num(a[:, 0]) * np.nan_to_num(a[:, 1]))
    cls = np.zeros(q.n, np.int64)
    for c, (lo, hi, _) in enumerate(BINS):
        cls[(mo >= lo) & (mo <= hi)] = c
    return dict(k=k, ptr=ptr, q=q, R=R, cls=cls, qi=np.repeat(np.arange(q.n), np.diff(ptr)))


def metrics(d, blend, nh):
    """Per-query NDCG@50 and Recall@50 of the blend over the candidate rows (labels of the keys file)."""
    ptr, qi = d["ptr"], d["qi"]
    o = np.lexsort((-blend, qi))
    pos = np.arange(len(o)) - ptr[qi[o]]
    top = pos < 50
    hit = d["k"]["label"][o][top].astype(np.float64)
    nq = len(ptr) - 1
    dcg = np.bincount(qi[o][top], weights=hit * W[pos[top]], minlength=nq)
    found = np.bincount(qi[o][top], weights=hit, minlength=nq)
    return dcg / CW[np.minimum(nh, 50)], found / nh


def blend_of(d, weights_per_query):
    out = np.zeros(len(d["qi"]))
    for j, r in enumerate(d["R"]):
        out += weights_per_query[d["qi"], j] * r
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--models", nargs="+", required=True)
    ap.add_argument("--by", default="class", choices=["class", "class_scen"])
    ap.add_argument("--step", type=float, default=0.1)
    ap.add_argument("--ver", default="v8")
    ap.add_argument("--min-q", type=int, default=300)
    ap.add_argument("--sets", nargs="*", default=["dev", "dev_uniform", "holdout", "test"])
    a = ap.parse_args()
    nm = len(a.models)
    assert nm in (2, 3)
    n = int(round(1 / a.step))
    grid = [np.asarray(c + (n - sum(c),), np.float64) / n for c in itertools.product(range(n + 1), repeat=nm - 1) if sum(c) <= n]

    dev = load_set(a.ver, "dev", a.models)
    hptr, _ = load_hidden(dev["q"])
    nh = np.maximum(np.diff(hptr), 1)
    per = []                                                  # per grid point: (ndcg, recall) per query
    for w in grid:
        per.append(metrics(dev, blend_of(dev, np.tile(w, (dev["q"].n, 1))), nh))
    glob = [hm(nd.mean(), rc.mean()) for nd, rc in per]
    g = int(np.argmax(glob))
    N, R = per[g][0].mean(), per[g][1].mean()
    wN, wR = 2 * R * R / (N + R) ** 2, 2 * N * N / (N + R) ** 2
    lin = np.stack([wN * nd + wR * rc for nd, rc in per])     # [grid, query]
    log(f"best single weight on dev: {dict(zip(a.models, grid[g].round(2)))} -> score {glob[g]:.4f} (ndcg {N:.4f}, recall {R:.4f})")
    for m, w in zip(a.models, np.eye(nm)):
        j = [i for i, x in enumerate(grid) if np.allclose(x, w)][0]
        log(f"   {m} alone: {glob[j]:.4f}")

    # weights per cell: class (and scenario), with fall-back on the class then on the global weight
    scen, cls = dev["q"].scen, dev["cls"]
    table = {}
    for c in range(len(BINS)):
        m = cls == c
        wc = grid[int(np.argmax(lin[:, m].sum(1)))] if m.sum() >= a.min_q else grid[g]
        table[(c, -1)] = wc
        log(f"   class {BINS[c][2]:5s}: {m.sum():5d} dev queries, weights {dict(zip(a.models, wc.round(2)))}, "
            f"linearised gain vs single weight {(lin[:, m].sum(1).max() - lin[g, m].sum()) / len(cls):+.5f}")
        if a.by == "class_scen":
            for s in np.unique(scen):
                ms = m & (scen == s)
                if ms.sum() >= a.min_q:
                    table[(c, int(s))] = grid[int(np.argmax(lin[:, ms].sum(1)))]
                    log(f"      x {SCEN_NAMES[s]:13s}: {ms.sum():5d} queries, weights {dict(zip(a.models, table[(c, int(s))].round(2)))}")

    def weights(d):
        out = np.zeros((d["q"].n, nm))
        for i in range(d["q"].n):
            out[i] = table.get((int(d["cls"][i]), int(d["q"].scen[i])), table[(int(d["cls"][i]), -1)])
        return out

    for s in a.sets:
        d = dev if s == "dev" else load_set(a.ver, s, a.models)
        b = blend_of(d, weights(d))
        (DATA / "preds" / a.out).mkdir(parents=True, exist_ok=True)
        np.save(DATA / "preds" / a.out / f"{s}.npy", b.astype(np.float32))
        if s in ("dev", "dev_uniform"):                       # labelled sets only: holdout and test are never read
            hp, _ = load_hidden(d["q"])
            nhs = np.maximum(np.diff(hp), 1)
            ref = metrics(d, blend_of(d, np.tile(grid[g], (d["q"].n, 1))), nhs)
            new = metrics(d, b, nhs)
            obs, lo, hi, _ = paired_bootstrap(ref, new, d["q"].scen)
            tag = "in sample, optimistic" if s == "dev" else "CONFIRMATION"
            log(f"[{s}] ({tag}) class-dependent weights {hm(new[0].mean(), new[1].mean()):.4f} vs single weight "
                f"{hm(ref[0].mean(), ref[1].mean()):.4f}: delta {obs:+.4f} [{lo:+.4f}, {hi:+.4f}]")
            for c in range(len(BINS)):
                m = d["cls"] == c
                if m.sum() >= 50:
                    o2, l2, h2, _ = paired_bootstrap((ref[0][m], ref[1][m]), (new[0][m], new[1][m]), d["q"].scen[m])
                    log(f"      class {BINS[c][2]:5s} ({m.mean():.3f} of the queries): {o2:+.4f} [{l2:+.4f}, {h2:+.4f}]")
        log(f"[{a.out}] {s}: {len(b):,} rows written")
    log("X_BLEND_CLASS DONE")


if __name__ == "__main__":
    main()
