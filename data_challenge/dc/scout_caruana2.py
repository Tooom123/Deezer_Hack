"""[folds variant, see dc.scout_caruana2 docstring below]
Greedy ensemble selection (Caruana et al., 2004) over EVERY per-row prediction of the tree (scout).

Pool: data/preds/* and data/nn/* that exist for dev, dev_uniform, holdout and test (optionally filtered).
Mix = dc.s2_mix: weighted mean of the within-query rank positions over the models that scored the row (NaN = unscored).
Selection on dev, with replacement: start from the best single model, then repeatedly add the model whose addition
gives the best harmonic mean NDCG@50 / Recall@50 on the candidate rows (labels of keys); stop after --steps or when no
addition gains more than 1e-5. dev_uniform is scored at every step (never used to choose). Holdout/test truth never read.

  python -m dc.scout_caruana <out> [--steps 40] [--procs 40] [--exclude regex] [--include regex]
  -> preds/<out>/<set>.npy (float32, -mixed position) for the 4 sets, preds/<out>/selection.json
"""
import argparse
import json
import multiprocessing as mp
import re
import time

import numpy as np

from dc.common import CW, DATA, FEATS, W, Queries, hm, load_hidden, log, paired_bootstrap

SETS = ("dev", "dev_uniform", "holdout", "test")
G = {}


def pool_models(inc, exc):
    out = []
    for root in ("preds", "nn"):
        for d in sorted((DATA / root).iterdir()):
            if d.is_dir() and all((d / f"{s}.npy").exists() for s in SETS):
                name = f"{root}/{d.name}"
                if (inc and not re.search(inc, name)) or (exc and re.search(exc, name)):
                    continue
                out.append(name)
    return out


def positions(args):
    name, s = args
    k = G["keys"][s]
    ptr, qi = k
    x = np.load(DATA / name / f"{s}.npy").astype(np.float64)
    if len(x) != len(qi):
        return None
    ok = ~np.isnan(x)
    v = np.where(ok, x, -np.inf)
    o = np.lexsort((-v, qi))
    p = np.empty(len(x), np.float32)
    p[o] = np.arange(len(x)) - ptr[qi[o]]
    p[~ok] = 0
    return p, ok


def metrics(s, b):
    ptr, qi = G["keys"][s]
    o = np.lexsort((-b, qi))
    pos = np.arange(len(o)) - ptr[qi[o]]
    top = pos < 50
    hit = G["label"][s][o][top]
    nq = len(ptr) - 1
    dcg = np.bincount(qi[o][top], weights=hit * W[pos[top]], minlength=nq)
    found = np.bincount(qi[o][top], weights=hit, minlength=nq)
    nh = G["nh"][s]
    return dcg / CW[np.minimum(nh, 50)], found / nh


def mixed(s, num, den):
    b = -num / np.maximum(den, 1e-12)
    b[den <= 0] = -1e9
    return b


def try_add(c):
    s = "dev"
    P, M = G["P"][s], G["M"][s]
    num = G["num"] + P[c] * M[c]
    den = G["den"] + M[c]
    nd, rc = metrics(s, mixed(s, num, den))
    return hm(nd.mean(), rc.mean())



def eval_path(args):
    """score on the TRAIN queries of path p after adding candidate c."""
    p, c = args
    rows, qsel = G["rows"][p], G["qtr"][p]
    num = G["num"][p] + G["P"][c, rows] * G["M"][c, rows]
    den = G["den"][p] + G["M"][c, rows]
    nd, rc = metrics_sub(p, mixed(None, num, den))
    return hm(nd.mean(), rc.mean())


def metrics_sub(p, b):
    ptr, qi, lab, nh = G["sub"][p]
    o = np.lexsort((-b, qi))
    pos = np.arange(len(o)) - ptr[qi[o]]
    top = pos < 50
    hit = lab[o][top]
    nq = len(ptr) - 1
    dcg = np.bincount(qi[o][top], weights=hit * W[pos[top]], minlength=nq)
    found = np.bincount(qi[o][top], weights=hit, minlength=nq)
    return dcg / CW[np.minimum(nh, 50)], found / nh


def make_sub(qmask):
    ptr = G["cptr"]
    qs = np.flatnonzero(qmask)
    lens = np.diff(ptr)[qs]
    rows = np.concatenate([np.arange(ptr[i], ptr[i + 1]) for i in qs])
    sptr = np.r_[0, np.cumsum(lens)].astype(np.int64)
    sqi = np.repeat(np.arange(len(qs)), lens)
    return rows, (sptr, sqi, G["clab"][rows], G["cnh"][qs])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--steps", type=int, default=30)
    ap.add_argument("--procs", type=int, default=44)
    ap.add_argument("--folds", type=int, default=2)
    ap.add_argument("--init", type=int, default=4, help="copies of the best single model at the start (small steps)")
    ap.add_argument("--include")
    ap.add_argument("--exclude")
    a = ap.parse_args()
    t0 = time.time()
    models = pool_models(a.include, a.exclude)
    log(f"[{a.out}] pool: {len(models)} models, dev + dev_uniform pooled, {a.folds} folds")
    G["keys"], G["q"] = {}, {}
    labs, nhs, lens = [], [], []
    for s in SETS:
        k = np.load(FEATS / "v8" / f"{s}.keys.npz")
        q = Queries(s)
        ptr = k["ptr"].astype(np.int64)
        assert len(ptr) - 1 == q.n and (k["qid"] == q.qid).all()
        G["keys"][s] = (ptr, np.repeat(np.arange(q.n), np.diff(ptr)))
        G["q"][s] = q
        if s in ("dev", "dev_uniform"):
            labs.append(k["label"].astype(np.float64))
            hp, _ = load_hidden(q)
            nhs.append(np.maximum(np.diff(hp), 1))
            lens.append(np.diff(ptr))
    G["clab"], G["cnh"] = np.concatenate(labs), np.concatenate(nhs)
    G["cptr"] = np.r_[0, np.cumsum(np.concatenate(lens))].astype(np.int64)
    nq = len(G["cnh"])
    with mp.get_context("fork").Pool(a.procs) as pool:
        P, M = [], []
        for s in ("dev", "dev_uniform"):
            res = pool.map(positions, [(m, s) for m in models], chunksize=1)
            P.append(res)
            log(f"   {s}: positions ({time.time() - t0:.0f}s)")
    keep = [i for i in range(len(models)) if P[0][i] is not None and P[1][i] is not None]
    models = [models[i] for i in keep]
    G["P"] = np.stack([np.concatenate([P[0][i][0], P[1][i][0]]) for i in keep])
    G["M"] = np.stack([np.concatenate([P[0][i][1], P[1][i][1]]) for i in keep]).astype(np.float32)
    del P
    nmod = len(models)
    rng = np.random.default_rng(11)
    fold = rng.integers(0, a.folds, nq)
    scen = np.concatenate([G["q"]["dev"].scen, G["q"]["dev_uniform"].scen])
    G["rows"], G["sub"], G["qtr"], G["num"], G["den"] = {}, {}, {}, {}, {}
    va = {}
    for f in range(a.folds):
        G["rows"][f], G["sub"][f] = make_sub(fold != f)
        G["qtr"][f] = None
        va[f] = make_sub(fold == f)
    log(f"   {nmod} models, {nq} queries, {G['P'].shape[1]:,} rows ({time.time() - t0:.0f}s)")

    def val_score(f, sel):
        rows, sub = va[f]
        num = sum(G["P"][c, rows] * G["M"][c, rows] for c in sel)
        den = sum(G["M"][c, rows] for c in sel)
        G["sub"]["v"] = sub
        return metrics_sub("v", mixed(None, num, den))

    sels = {f: [] for f in range(a.folds)}
    best = {f: -1.0 for f in range(a.folds)}
    curve = []
    for step in range(a.steps):
        for f in range(a.folds):
            rows = G["rows"][f]
            if sels[f]:
                G["num"][f] = sum(G["P"][c, rows] * G["M"][c, rows] for c in sels[f]).astype(np.float32)
                G["den"][f] = sum(G["M"][c, rows] for c in sels[f]).astype(np.float32)
            else:
                G["num"][f] = np.zeros(len(rows), np.float32)
                G["den"][f] = np.zeros(len(rows), np.float32)
        with mp.get_context("fork").Pool(a.procs) as pool:
            sc = pool.map(eval_path, [(f, c) for f in range(a.folds) for c in range(nmod)], chunksize=2)
        sc = np.asarray(sc).reshape(a.folds, nmod)
        vals, picks = [], []
        for f in range(a.folds):
            c = int(np.argmax(sc[f]))
            sels[f].extend([c] * (a.init if not sels[f] else 1))
            best[f] = sc[f, c]
            v = val_score(f, sels[f])
            vals.append(v)
            picks.append(models[c])
        # pooled held-out score: each query scored by the selection that did not see it
        nd = np.zeros(nq); rc = np.zeros(nq)
        for f in range(a.folds):
            m = fold == f
            nd[m], rc[m] = vals[f]
        curve.append((hm(nd.mean(), rc.mean()), nd.copy(), rc.copy()))
        log(f"   step {step}: picks {picks} · train {[round(best[f], 4) for f in range(a.folds)]} · "
            f"HELD-OUT {curve[-1][0]:.4f} ({time.time() - t0:.0f}s)")
    hs = [c[0] for c in curve]
    k = int(np.argmax(hs))
    log(f"[{a.out}] best number of steps on the held-out curve: {k + 1} (held-out {hs[k]:.4f}; step 1 = best single {hs[0]:.4f})")
    o, lo, hi, p = paired_bootstrap((curve[0][1], curve[0][2]), (curve[k][1], curve[k][2]), scen)
    log(f"[{a.out}] held-out gain of the selection over the best single model: {o:+.4f} [{lo:+.4f}, {hi:+.4f}] P(>0) {p:.2f}")
    cnt = {}
    for f in range(a.folds):
        for c in sels[f][:k + a.init]:
            cnt[models[c]] = cnt.get(models[c], 0) + 1
    log(f"[{a.out}] bagged selection (sum of the {a.folds} folds, {k + 1} steps each): {cnt}")
    outd = DATA / "preds" / a.out
    outd.mkdir(parents=True, exist_ok=True)
    for s in SETS:
        num, den = 0, 0
        for m, w in cnt.items():
            pp, ok = positions((m, s))
            num = num + w * pp * ok
            den = den + w * ok.astype(np.float32)
        np.save(outd / f"{s}.npy", mixed(None, np.asarray(num, np.float32), np.asarray(den, np.float32)).astype(np.float32))
        log(f"[{a.out}] {s} written")
    (outd / "selection.json").write_text(json.dumps(dict(weights=cnt, curve=hs, steps=k + 1), indent=1))
    log(f"[{a.out}] SC_CARUANA2 DONE in {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
