"""Greedy ensemble selection (Caruana et al., 2004) over EVERY per-row prediction of the tree (scout).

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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--steps", type=int, default=40)
    ap.add_argument("--procs", type=int, default=40)
    ap.add_argument("--include")
    ap.add_argument("--exclude")
    a = ap.parse_args()
    t0 = time.time()
    models = pool_models(a.include, a.exclude)
    log(f"[{a.out}] pool: {len(models)} models")
    G["keys"], G["label"], G["nh"], G["q"] = {}, {}, {}, {}
    for s in SETS:
        k = np.load(FEATS / "v8" / f"{s}.keys.npz")
        q = Queries(s)
        ptr = k["ptr"].astype(np.int64)
        assert len(ptr) - 1 == q.n and (k["qid"] == q.qid).all()
        G["keys"][s] = (ptr, np.repeat(np.arange(q.n), np.diff(ptr)))
        G["q"][s] = q
        if s in ("dev", "dev_uniform"):
            G["label"][s] = k["label"].astype(np.float64)
            hp, _ = load_hidden(q)
            G["nh"][s] = np.maximum(np.diff(hp), 1)
    G["P"], G["M"] = {}, {}
    with mp.get_context("fork").Pool(a.procs) as pool:
        for s in ("dev", "dev_uniform"):
            res = pool.map(positions, [(m, s) for m in models], chunksize=1)
            keep = [i for i, r in enumerate(res) if r is not None]
            if len(keep) < len(models):
                log(f"   {s}: {len(models) - len(keep)} models dropped (row count differs)")
            models = [models[i] for i in keep]
            res = [res[i] for i in keep]
            if s == "dev_uniform":   # align the dev arrays with the models kept here
                G["P"]["dev"], G["M"]["dev"] = G["P"]["dev"][keep], G["M"]["dev"][keep]
            G["P"][s] = np.stack([r[0] for r in res])
            G["M"][s] = np.stack([r[1] for r in res]).astype(np.float32)
            log(f"   {s}: positions of {len(models)} models ({time.time() - t0:.0f}s)")
    # re-align dev if dev_uniform dropped models
    nmod = G["P"]["dev_uniform"].shape[0]
    if G["P"]["dev"].shape[0] != nmod:
        raise SystemExit("model lists differ between dev and dev_uniform; rerun with --exclude")
    n_rows = G["P"]["dev"].shape[1]
    G["num"], G["den"] = np.zeros(n_rows, np.float32), np.zeros(n_rows, np.float32)
    with mp.get_context("fork").Pool(a.procs) as pool:
        sc = pool.map(try_add, range(nmod), chunksize=1)
    order = np.argsort(sc)[::-1]
    log("   best singles on dev: " + ", ".join(f"{models[i]} {sc[i]:.4f}" for i in order[:10]))
    sel = [int(order[0])]
    best = sc[order[0]]

    def du_score(sel):
        s = "dev_uniform"
        P, M = G["P"][s], G["M"][s]
        num = sum(P[c] * M[c] for c in sel)
        den = sum(M[c] for c in sel)
        return metrics(s, mixed(s, num, den))

    ref_du = du_score(sel)
    ref_dev = None
    hist = []
    for step in range(a.steps):
        G["num"] = sum(G["P"]["dev"][c] * G["M"]["dev"][c] for c in sel).astype(np.float32)
        G["den"] = sum(G["M"]["dev"][c] for c in sel).astype(np.float32)
        with mp.get_context("fork").Pool(a.procs) as pool:
            sc = pool.map(try_add, range(nmod), chunksize=1)
        c = int(np.argmax(sc))
        if sc[c] <= best + 1e-5:
            log(f"   step {step}: no gain (best addition {models[c]} {sc[c]:.4f}), stop")
            break
        sel.append(c)
        best = sc[c]
        du = du_score(sel)
        hist.append((models[c], best, hm(du[0].mean(), du[1].mean())))
        log(f"   step {step}: + {models[c]:28s} dev {best:.4f} · dev_uniform {hist[-1][2]:.4f} ({time.time() - t0:.0f}s)")
    cnt = {}
    for c in sel:
        cnt[models[c]] = cnt.get(models[c], 0) + 1
    log(f"[{a.out}] selection ({len(sel)} picks, {len(cnt)} models): {cnt}")
    du = du_score(sel)
    o, lo, hi, p = paired_bootstrap(ref_du, du, G["q"]["dev_uniform"].scen)
    log(f"[dev_uniform] ensemble {hm(du[0].mean(), du[1].mean()):.4f} vs best single {models[sel[0]]} "
        f"{hm(ref_du[0].mean(), ref_du[1].mean()):.4f}: {o:+.4f} [{lo:+.4f}, {hi:+.4f}] P(>0) {p:.2f}")
    outd = DATA / "preds" / a.out
    outd.mkdir(parents=True, exist_ok=True)
    for s in SETS:
        if s in G["P"]:
            num = sum(G["P"][s][c] * G["M"][s][c] for c in sel)
            den = sum(G["M"][s][c] for c in sel)
        else:
            num, den = 0, 0
            for m, w in cnt.items():
                p, ok = positions((m, s))
                num = num + w * p * ok
                den = den + w * ok.astype(np.float32)
        np.save(outd / f"{s}.npy", mixed(s, np.asarray(num, np.float32), np.asarray(den, np.float32)).astype(np.float32))
        log(f"[{a.out}] {s} written")
    (outd / "selection.json").write_text(json.dumps(dict(weights=cnt, history=hist), indent=1))
    log(f"[{a.out}] SC_CARUANA DONE in {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
