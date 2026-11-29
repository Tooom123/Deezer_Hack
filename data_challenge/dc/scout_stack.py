"""Learned final blend (scout): a small LightGBM lambdarank on top of the components' rank positions, trained on `dev`
(where every component is out of sample), checked on `dev_uniform`. Alternative to the linear weights of dc.scout_mixw.

Rows: per query, the top --top rows (default 300) of the reference position mix (dc.s2_mix with --ref weights); the
other rows keep the reference order below them (they rarely reach the top 50).
Features per row (only rank positions, no raw score, so nothing depends on a component's scale):
  per model: position in the query (NaN row -> --top * 4), missing flag;
  across models: reference mix position, min / max / std of the positions of the models that scored the row,
                 number of models that scored it;
  per query: scenario, richness class (dc.x_blend_class), number of candidate rows.
Training: label = keys["label"], groups = queries, lambdarank with truncation at 50.
  1. 2-fold cross-fit on dev queries -> out-of-fold dev score, compared with the reference mix and the best global
     linear weights of the same grid as scout_mixw (chosen in sample on dev, so the comparison favours the linear mix);
  2. refit on all of dev with the cross-fit's mean best iteration -> dev_uniform (CHECK, never used to fit or choose),
     holdout, test.
Holdout and test truth are never read.

  python -m dc.scout_stack <out> --models a b c [--ref 1 1 2] [--top 300] [--rounds 600] [--lr 0.05] [--leaves 31] [--objective lambdarank|binary] [--min-leaf 200]
                           [--ver v8] [--sets dev dev_uniform holdout test]
  -> preds/<out>/<set>.npy (float32, higher = better; dev = out-of-fold), preds/<out>/report.json
"""
import argparse
import json
import time

import lightgbm as lgb
import numpy as np

from dc.common import DATA, SCEN_NAMES, hm, log, paired_bootstrap
from dc.scout_mixw import load_set, metrics, mix


def features(d, ref, top):
    nq = d["q"].n
    base = mix(d, np.broadcast_to(ref, (nq, len(ref))))          # -reference position
    ptr, qi = d["ptr"], d["qi"]
    o = np.lexsort((-base, qi))
    rpos = np.empty(len(o), np.int64)
    rpos[o] = np.arange(len(o)) - ptr[qi[o]]
    keep = rpos < top
    P, M = d["P"][keep], d["M"][keep]
    big = np.float32(top * 4)
    Pm = np.where(M > 0, P, np.nan)
    with np.errstate(all="ignore"):
        cols = [np.where(M > 0, P, big), M,
                rpos[keep, None].astype(np.float32),
                np.nanmin(Pm, 1, keepdims=True), np.nanmax(Pm, 1, keepdims=True), np.nanstd(Pm, 1, keepdims=True),
                M.sum(1, keepdims=True),
                d["scen"][qi[keep], None].astype(np.float32), d["cls"][qi[keep], None].astype(np.float32),
                np.diff(ptr)[qi[keep], None].astype(np.float32)]
    X = np.nan_to_num(np.hstack(cols).astype(np.float32), nan=big)
    return X, keep, rpos, base


def names(models):
    return ([f"pos_{m}" for m in models] + [f"miss_{m}" for m in models] +
            ["ref_pos", "pos_min", "pos_max", "pos_std", "n_scored", "scen", "cls", "n_rows"])


def full_score(d, keep, rpos, pred_keep):
    """Learned score on the kept rows, reference order below them."""
    out = -1e6 - rpos.astype(np.float64)
    out[keep] = pred_keep
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--models", nargs="+", required=True)
    ap.add_argument("--ref", nargs="*", type=float)
    ap.add_argument("--top", type=int, default=300)
    ap.add_argument("--rounds", type=int, default=600)
    ap.add_argument("--lr", type=float, default=0.05)
    ap.add_argument("--leaves", type=int, default=31)
    ap.add_argument("--objective", default="lambdarank", choices=["lambdarank", "binary"])
    ap.add_argument("--min-leaf", type=int, default=200)
    ap.add_argument("--step", type=float, default=0.25)
    ap.add_argument("--ver", default="v8")
    ap.add_argument("--sets", nargs="*", default=["dev", "dev_uniform", "holdout", "test"])
    a = ap.parse_args()
    t0 = time.time()
    models, nm = a.models, len(a.models)
    ref = np.asarray(a.ref if a.ref else ([1, 1, 2] if nm == 3 else [1] * nm), np.float64)
    ref /= ref.sum()
    params = dict(objective=a.objective, eval_at=[50], metric="ndcg",
                  learning_rate=a.lr, num_leaves=a.leaves, min_data_in_leaf=a.min_leaf, feature_fraction=0.9,
                  bagging_fraction=0.8, bagging_freq=1, lambda_l2=1.0, verbose=-1, num_threads=8, seed=7)
    if a.objective == "lambdarank":
        params["lambdarank_truncation_level"] = 50
    fn = names(models)
    log(f"[{a.out}] stack of {nm} models {models}, ref {ref.round(3).tolist()}, top {a.top}")

    dev = load_set(a.ver, "dev", models, True)
    dev["P"] = np.where(dev["M"] > 0, dev["PM"], 0).astype(np.float32)
    X, keep, rpos, base = features(dev, ref, a.top)
    y = dev["label"][keep]
    qk = dev["qi"][keep]
    nq = dev["q"].n
    log(f"   dev: {keep.sum():,} rows kept ({keep.mean():.3f}), positives kept {y.sum() / max(dev['label'].sum(), 1):.3f} of all")

    # best global linear weights on dev (same grid as scout_mixw), for the comparison
    import itertools
    n = int(round(1 / a.step))
    grid = [np.asarray(c + (n - sum(c),), np.float64) / n for c in itertools.product(range(n + 1), repeat=nm - 1) if sum(c) <= n]
    sc = [(hm(*[v.mean() for v in metrics(dev, mix(dev, np.broadcast_to(w, (nq, nm))))]), i) for i, w in enumerate(grid)]
    wbest = grid[max(sc)[1]]
    log(f"   best global linear weights on dev: {wbest.round(3).tolist()} ({max(sc)[0]:.4f})")

    # 2-fold cross-fit on queries
    rng = np.random.default_rng(7)
    fold_q = rng.integers(0, 2, nq)
    fr = fold_q[qk]
    oof = np.zeros(len(y))
    iters = []
    for f in (0, 1):
        tr, va = fr != f, fr == f
        gtr = np.bincount(qk[tr], minlength=nq)
        gva = np.bincount(qk[va], minlength=nq)
        dtr = lgb.Dataset(X[tr], y[tr], group=gtr[gtr > 0], feature_name=fn, free_raw_data=False)
        dva = lgb.Dataset(X[va], y[va], group=gva[gva > 0], reference=dtr)
        m = lgb.train(params, dtr, a.rounds, valid_sets=[dva], callbacks=[lgb.early_stopping(60, verbose=False)])
        iters.append(m.best_iteration or a.rounds)
        oof[va] = m.predict(X[va], num_iteration=iters[-1])
        log(f"   fold {f}: best iteration {iters[-1]}, valid ndcg@50 (rows kept) {m.best_score['valid_0']['ndcg@50']:.4f}")
    imp = m.feature_importance("gain")
    log("   gain importance: " + ", ".join(f"{fn[i]} {imp[i] / imp.sum():.2f}" for i in np.argsort(-imp)[:10]))
    rep = dict(models=models, ref=ref.tolist(), top=a.top, best_linear=wbest.tolist(), iters=iters, scores={})

    def report(s, d, learned):
        nqs = d["q"].n
        r_ = metrics(d, mix(d, np.broadcast_to(ref, (nqs, nm))))
        gl = metrics(d, mix(d, np.broadcast_to(wbest, (nqs, nm))))
        st = metrics(d, learned)
        f = lambda v, m=slice(None): hm(v[0][m].mean(), v[1][m].mean())   # noqa: E731
        tag = "OUT-OF-FOLD" if s == "dev" else "CHECK, never used to fit"
        log(f"[{s}] ({tag}) ref {f(r_):.4f} · best linear {f(gl):.4f} · stack {f(st):.4f}")
        rep["scores"][s] = dict(ref=f(r_), linear=f(gl), stack=f(st))
        for nm_, x, yv in (("stack vs ref", r_, st), ("stack vs best linear", gl, st)):
            o, lo, hi, p = paired_bootstrap(x, yv, d["scen"])
            log(f"      {nm_:22s} {o:+.4f} [{lo:+.4f}, {hi:+.4f}]  P(>0) {p:.2f}")
            rep["scores"][f"{s}/{nm_}"] = [round(o, 5), round(lo, 5), round(hi, 5)]
        for sn in np.unique(d["scen"]):
            mm = d["scen"] == sn
            log(f"      {SCEN_NAMES[sn]:13s} ref {f(r_, mm):.4f} · linear {f(gl, mm):.4f} · stack {f(st, mm):.4f}")

    outd = DATA / "preds" / a.out
    outd.mkdir(parents=True, exist_ok=True)
    dev_score = full_score(dev, keep, rpos, oof)
    report("dev", dev, dev_score)
    if "dev" in a.sets:
        np.save(outd / "dev.npy", dev_score.astype(np.float32))

    g = np.bincount(qk, minlength=nq)
    nr = int(np.mean(iters) * 1.1)
    model = lgb.train(params, lgb.Dataset(X, y, group=g[g > 0], feature_name=fn), nr)
    model.save_model(str(outd / "model.txt"))
    log(f"   refit on all dev: {nr} rounds")
    del dev, X
    for s in a.sets:
        if s == "dev":
            continue
        lab = s == "dev_uniform"
        d = load_set(a.ver, s, models, lab)
        d["P"] = np.where(d["M"] > 0, d["PM"], 0).astype(np.float32)
        Xs, ks, rp, _ = features(d, ref, a.top)
        sc_ = full_score(d, ks, rp, model.predict(Xs))
        np.save(outd / f"{s}.npy", sc_.astype(np.float32))
        if lab:
            report(s, d, sc_)
        log(f"[{a.out}] {s}: {len(sc_):,} rows written")
    (outd / "report.json").write_text(json.dumps(rep, indent=1))
    log(f"[{a.out}] SCOUT_STACK DONE in {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
