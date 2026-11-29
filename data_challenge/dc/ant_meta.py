"""Antagonist: residual meta-model on top of the final mix (1,000-candidate tree).

LightGBM lambdarank whose init score is a strictly decreasing function of the reference mix position
(-k * log(1 + position)), so with zero trees it IS the reference order and the trees only learn a correction.
Rows: top --top rows of the reference per query (others keep the reference order below).
Features: reference position; per model, within-query position and score standardised among the kept rows (NaN kept);
the --xver feature matrix (first-pass features, S1 / cknn scores, list context); scenario; number of rows.
Fit: K-fold cross-fit over the queries of dev + dev_uniform together (each query predicted by a model that never saw
it), « titre seul » queries not used for fitting; then one fit on all of them for holdout and test.
Holdout and test truth are never read.

  python -m dc.ant_meta <out> --ref mx_c_b2 --models a b c [--top 150] [--k 1.0] [--rounds 100 200 400] ...
  -> preds/<out>_r<rounds>/<set>.npy (dev, dev_uniform out of fold), report on stdout
"""
import argparse
import time
from concurrent.futures import ProcessPoolExecutor

import lightgbm as lgb
import numpy as np

from dc.common import DATA, FEATS, SCEN_NAMES, Queries, load_hidden, log, paired_bootstrap, hm
from dc.scout_mixw import metrics

G = {}


def pos_of(x, ptr, qi):
    v = np.where(np.isnan(x), -np.inf, x)
    o = np.lexsort((-v, qi))
    pos = np.empty(len(x), np.float32)
    pos[o] = np.arange(len(x)) - ptr[qi[o]]
    return pos


def load(s, a, labels):
    k = np.load(FEATS / "v8" / f"{s}.keys.npz")
    ptr = k["ptr"].astype(np.int64)
    q = Queries(s)
    nq = q.n
    assert len(ptr) - 1 == nq and (k["qid"] == q.qid).all()
    qi = np.repeat(np.arange(nq), np.diff(ptr))
    ref = np.load(DATA / "preds" / a.ref / f"{s}.npy").astype(np.float64)
    rpos = pos_of(ref, ptr, qi)
    idx = np.flatnonzero(rpos < a.top)
    qk = qi[idx]
    cols, names = [rpos[idx]], ["ref_pos"]
    for m in a.models:
        x = np.load(DATA / "preds" / m / f"{s}.npy").astype(np.float64)
        assert len(x) == len(qi), f"{m}/{s}"
        bad = np.isnan(x)
        p = pos_of(x, ptr, qi)
        p[bad] = np.nan
        xk, ok = x[idx], ~bad[idx]
        cnt = np.maximum(np.bincount(qk[ok], minlength=nq), 1)
        mu = np.bincount(qk[ok], weights=xk[ok], minlength=nq) / cnt
        sd = np.sqrt(np.maximum(np.bincount(qk[ok], weights=xk[ok] ** 2, minlength=nq) / cnt - mu ** 2, 1e-12))
        cols += [p[idx], ((xk - mu[qk]) / sd[qk]).astype(np.float32)]
        names += [f"pos_{m}", f"z_{m}"]
    scen = q.scen.astype(np.int64)
    cols += [scen[qk].astype(np.float32), np.diff(ptr)[qk].astype(np.float32)]
    names += ["scen", "n_rows"]
    X = np.column_stack(cols).astype(np.float32)
    if a.xver != "none":
        F = np.load(FEATS / a.xver / f"{s}.X.npy", mmap_mode="r")
        assert len(F) == len(qi)
        X = np.hstack([X, np.asarray(F[idx], np.float32)])
        names += [f"f{j}" for j in range(F.shape[1])]
    d = dict(s=s, ptr=ptr, q=q, qi=qi, idx=idx, qk=qk, rpos=rpos, scen=scen, X=X, names=names, nq=nq,
             init=(-a.k * np.log1p(rpos[idx])).astype(np.float64))
    if labels:
        hp, _ = load_hidden(q)
        d["nh"] = np.maximum(np.diff(hp), 1)
        d["label"] = k["label"].astype(np.float64)
    log(f"   {s}: {nq} queries, {len(idx):,} rows kept, {X.shape[1]} features"
        + (f", positives kept {d['label'][idx].sum() / d['label'].sum():.3f}" if labels else ""))
    return d


def fit_predict(job):
    """job = (tag, train query mask over the stacked fit queries, list of (name, row mask) to predict)."""
    tag, trq, a = job
    X, y, qg, init, scen_q = G["X"], G["y"], G["qg"], G["init"], G["scen_q"]
    rows = trq[qg] & (scen_q[qg] != 0)
    g = np.bincount(qg[rows], minlength=len(trq))
    P = dict(objective="lambdarank", lambdarank_truncation_level=a.trunc, learning_rate=a.lr, num_leaves=a.leaves,
             min_data_in_leaf=a.min_leaf, feature_fraction=a.ff, bagging_fraction=0.8, bagging_freq=1, lambda_l2=a.l2,
             verbose=-1, num_threads=a.threads, seed=7, max_bin=127)
    t0 = time.time()
    if a.obj == "hm":
        P.update(objective=make_hm(rows, g[g > 0], a, int(tag[-1]) % 2 if tag != "full" else 0), lambda_l2=0.0,
                 min_sum_hessian_in_leaf=0.0)
    m = lgb.train(P, lgb.Dataset(X[rows], y[rows], group=g[g > 0], init_score=init[rows], feature_name=G["names"]),
                  max(a.rounds))
    out = {}
    if tag == "full":
        for nm in ("holdout", "test"):
            out[nm] = {r: m.predict(G[nm]["X"], num_iteration=r, num_threads=a.threads) for r in a.rounds}
        imp = m.feature_importance("gain")
        out["imp"] = ", ".join(f"{G['names'][i]} {imp[i] / imp.sum():.3f}" for i in np.argsort(-imp)[:25])
    else:
        te = ~trq[qg]
        out["te"] = te
        out["oof"] = {r: m.predict(X[te], num_iteration=r, num_threads=a.threads) for r in a.rounds}
    print(f"   [{tag}] {rows.sum():,} train rows, {time.time() - t0:.0f}s", flush=True)
    return tag, out


def make_hm(rows, cnt, a, gpu):
    """Custom lambda objective on the challenge score: pair weight = wN * |dNDCG@50| + wR * |d soft Recall@50|."""
    import torch
    from dc.common import CW
    dev = torch.device(f"cuda:{gpu}")
    ng, L = len(cnt), int(cnt.max())
    rq = np.repeat(np.arange(ng), cnt)
    wp = np.arange(len(rq)) - np.repeat(np.cumsum(cnt) - cnt, cnt)
    qs = G["qg"][rows][np.cumsum(cnt) - 1]
    nh = G["nh"][qs].astype(np.float64)
    rq_t, wp_t = torch.as_tensor(rq, device=dev), torch.as_tensor(wp, device=dev)
    Y = torch.zeros((ng, L), device=dev); Y[rq_t, wp_t] = torch.as_tensor(G["y"][rows], dtype=torch.float32, device=dev)
    Mk = torch.zeros((ng, L), device=dev); Mk[rq_t, wp_t] = 1.0
    idcg = torch.as_tensor(CW[np.minimum(nh, 50).astype(int)], dtype=torch.float32, device=dev)[:, None]
    nh_t = torch.as_tensor(nh, dtype=torch.float32, device=dev)[:, None]
    ar = torch.arange(L, device=dev, dtype=torch.float32)

    def fobj(preds, ds):
        S = torch.full((ng, L), -1e9, device=dev); S[rq_t, wp_t] = torch.as_tensor(preds, dtype=torch.float32, device=dev)
        Gr, He = torch.zeros((ng, L), device=dev), torch.zeros((ng, L), device=dev)
        for b in range(0, ng, 2048):
            sl = slice(b, b + 2048)
            s = S[sl]
            rank = torch.empty_like(s); rank.scatter_(1, torch.argsort(s, 1, descending=True), ar.expand_as(s).contiguous())
            D = torch.where(rank < 50, 1.0 / torch.log2(rank + 2.0), torch.zeros_like(rank)) / idcg[sl]
            C = torch.sigmoid((49.5 - rank) / a.tau) / nh_t[sl]
            dl = a.wn * (D[:, :, None] - D[:, None, :]).abs() + a.wr * (C[:, :, None] - C[:, None, :]).abs()
            Wp = (Y[sl] * Mk[sl])[:, :, None] * ((1 - Y[sl]) * Mk[sl])[:, None, :] * dl
            rho = torch.sigmoid(-(s[:, :, None] - s[:, None, :]))
            lam, hh = rho * Wp, rho * (1 - rho) * Wp
            Gr[sl] = -lam.sum(2) + lam.sum(1)
            He[sl] = hh.sum(2) + hh.sum(1)
        return (Gr[rq_t, wp_t] * 100).double().cpu().numpy(), (He[rq_t, wp_t] * 100 + 1e-9).double().cpu().numpy()
    return fobj


def full_score(d, init, corr):
    out = -1e6 - d["rpos"].astype(np.float64)
    out[d["idx"]] = init + corr
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--ref", default="mx_c_b2")
    ap.add_argument("--models", nargs="+", required=True)
    ap.add_argument("--xver", default="v9h4")
    ap.add_argument("--top", type=int, default=150)
    ap.add_argument("--k", type=float, default=1.0)
    ap.add_argument("--rounds", nargs="+", type=int, default=[50, 100, 200, 400])
    ap.add_argument("--lr", type=float, default=0.04)
    ap.add_argument("--leaves", type=int, default=31)
    ap.add_argument("--min-leaf", type=int, default=300)
    ap.add_argument("--ff", type=float, default=0.5)
    ap.add_argument("--l2", type=float, default=10.0)
    ap.add_argument("--trunc", type=int, default=60)
    ap.add_argument("--folds", type=int, default=4)
    ap.add_argument("--threads", type=int, default=9)
    ap.add_argument("--no-test", action="store_true")
    ap.add_argument("--obj", default="lambdarank")
    ap.add_argument("--wn", type=float, default=0.34)
    ap.add_argument("--wr", type=float, default=0.69)
    ap.add_argument("--tau", type=float, default=4.0)
    a = ap.parse_args()
    log(f"[{a.out}] {vars(a)}")
    fit = [load(s, a, True) for s in ("dev", "dev_uniform")]
    off = np.cumsum([0] + [d["nq"] for d in fit])
    G.update(X=np.vstack([d["X"] for d in fit]), y=np.concatenate([d["label"][d["idx"]] for d in fit]),
             qg=np.concatenate([d["qk"] + off[i] for i, d in enumerate(fit)]),
             init=np.concatenate([d["init"] for d in fit]), nh=np.concatenate([d["nh"] for d in fit]), scen_q=np.concatenate([d["scen"] for d in fit]),
             names=fit[0]["names"])
    for d in fit:
        del d["X"]
    nqt = off[-1]
    fold = np.random.default_rng(11).integers(0, a.folds, nqt)
    jobs = [(f"fold{f}", fold != f, a) for f in range(a.folds)]
    if not a.no_test:
        for s in ("holdout", "test"):
            G[s] = load(s, a, False)
        jobs.append(("full", np.ones(nqt, bool), a))
    import multiprocessing as mp
    with ProcessPoolExecutor(len(jobs), mp_context=mp.get_context("fork")) as ex:
        res = dict(ex.map(fit_predict, jobs))
    corr = {r: np.zeros(len(G["y"])) for r in a.rounds}
    for f in range(a.folds):
        for r in a.rounds:
            corr[r][res[f"fold{f}"]["te"]] = res[f"fold{f}"]["oof"][r]
    nr = np.cumsum([0] + [len(d["idx"]) for d in fit])
    for r in a.rounds:
        dd = DATA / "preds" / f"{a.out}_r{r}"
        dd.mkdir(parents=True, exist_ok=True)
        for i, d in enumerate(fit):
            sl = slice(nr[i], nr[i + 1])
            sc = full_score(d, d["init"], corr[r][sl])
            np.save(dd / f"{d['s']}.npy", sc.astype(np.float32))
            m0, m1 = metrics(d, -d["rpos"].astype(np.float64)), metrics(d, sc)
            o, lo, hi, p = paired_bootstrap(m0, m1, d["scen"])
            per = " ".join(f"{SCEN_NAMES[sn][:9]} {hm(m1[0][d['scen'] == sn].mean(), m1[1][d['scen'] == sn].mean()) - hm(m0[0][d['scen'] == sn].mean(), m0[1][d['scen'] == sn].mean()):+.4f}"
                           for sn in np.unique(d["scen"]) if sn != 0)
            log(f"RES r{r} {d['s']} (out of fold): ref {hm(m0[0].mean(), m0[1].mean()):.4f} -> {hm(m1[0].mean(), m1[1].mean()):.4f}"
                f"  d {o:+.4f} [{lo:+.4f}, {hi:+.4f}] P {p:.2f} dN {m1[0].mean() - m0[0].mean():+.4f} dR {m1[1].mean() - m0[1].mean():+.4f} | {per}")
        if not a.no_test:
            for s in ("holdout", "test"):
                d = G[s]
                np.save(dd / f"{s}.npy", full_score(d, d["init"], res["full"][s][r]).astype(np.float32))
    if not a.no_test:
        log("   gain importance (full fit): " + res["full"]["imp"])
    log(f"[{a.out}] ANT_META DONE")


if __name__ == "__main__":
    main()
