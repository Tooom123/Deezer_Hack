"""Second stage: LightGBM re-ranker over the features of dc.feats.

  uv run python -m dc.rerank <run name> --objective lambdarank|binary [--ver v1] [--n-train 15000] [--predict dev dev_uniform]
Trains on the first --n-train queries of rr_train (queries without any positive are dropped), early-stops on the
last --n-valid queries of rr_train (never on dev), then writes data/runs/<run name>/<set>.parquet for the --predict
sets: top 50 by model score, padded like every other run (exact-title counts, then popularity).
Selection between models is always done with `dc.harness score <run> --vs <reference>` on dev.
"""
import argparse
import json
import os

import lightgbm as lgb
import numpy as np

from dc.common import DATA, FEATS, MODELS, Base, Queries, load_cands, log, mode_of, write_run
from dc.feats import FEATURES
from dc.make_run import pad_tops


def load(ver, set_name, mmap=True):
    X = np.load(FEATS / ver / f"{set_name}.X.npy", mmap_mode="r" if mmap else None)
    k = np.load(FEATS / ver / f"{set_name}.keys.npz")
    return X, k


def column(X, name):
    """One feature column of a (memory-mapped) matrix, read by blocks."""
    j = FEATURES.index(name)
    return np.concatenate([np.asarray(X[i:i + 4_000_000, j]) for i in range(0, len(X), 4_000_000)])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("name")
    ap.add_argument("--objective", default="lambdarank", choices=["lambdarank", "binary"])
    ap.add_argument("--ver", default="v1")
    ap.add_argument("--n-train", type=int, default=15000)
    ap.add_argument("--n-valid", type=int, default=3000)
    ap.add_argument("--predict", nargs="*", default=["dev", "dev_uniform"])
    ap.add_argument("--lr", type=float, default=0.08)
    ap.add_argument("--leaves", type=int, default=127)
    ap.add_argument("--min-leaf", type=int, default=200)
    ap.add_argument("--rounds", type=int, default=2000)
    ap.add_argument("--trunc", type=int, default=80)
    ap.add_argument("--drop", nargs="*", default=[], help="features to ignore")
    ap.add_argument("--neg-per-pos", type=float, default=0, help="binary only: keep this many negatives per positive (0 = all)")
    ap.add_argument("--predict-only", action="store_true")
    ap.add_argument("--max-rank", type=int, default=0, help="train and rank only the rows whose --rank-col is below this (0 = all); "
                    "the other rows keep the order of that column, below every re-ranked row")
    ap.add_argument("--rank-col", default="knn_rank", help="feature holding a rank inside the query (knn_rank, st_rank, ...)")
    ap.add_argument("--train-scen", type=int, nargs="*", default=None, help="train on these scenario ids only (see dc.merge_preds)")
    ap.add_argument("--oof", type=int, default=0, help="K: only write the K-fold out-of-fold scores of rr_train under data/preds/<name>/")
    ap.add_argument("--oof-rounds", type=int, default=400)
    a = ap.parse_args()
    global FEATURES
    if a.ver.startswith("v2"):
        from dc.feats2 import FEATURES
    elif a.ver.startswith("v9"):
        from dc.feats9 import FEATURES
    elif a.ver.startswith("v8"):
        from dc.feats8 import FEATURES
    elif a.ver.startswith("v7"):
        from dc.feats7 import FEATURES
    elif a.ver.startswith("v6"):
        from dc.feats6 import FEATURES
    elif a.ver.startswith("v5"):
        from dc.feats5 import FEATURES
    elif a.ver[:2] in ("v3", "v4"):
        from dc.feats3 import features_of
        FEATURES = features_of(a.ver[:2])
    MODELS.mkdir(parents=True, exist_ok=True)
    model_path = MODELS / f"{a.name}.txt"
    cols = [i for i, f in enumerate(FEATURES) if f not in a.drop]
    names = [FEATURES[i] for i in cols]

    if a.oof:
        # Out-of-fold scores of every rr_train row (for a second-stage model): K models, each trained on the queries of
        # the other folds with a fixed number of rounds (the full model's best iteration), each scoring its own fold.
        X, k = load(a.ver, "rr_train")
        ptr, label = k["ptr"], k["label"]
        nq = len(ptr) - 1
        r = np.repeat(np.arange(nq), np.diff(ptr))
        fold = np.arange(nq) % a.oof
        haspos = np.bincount(r, weights=label, minlength=nq) > 0
        params = dict(objective=a.objective, learning_rate=a.lr, num_leaves=a.leaves, min_data_in_leaf=a.min_leaf,
                      feature_fraction=0.8, bagging_fraction=0.8, bagging_freq=1, lambda_l2=10.0, max_bin=255,
                      num_threads=int(os.environ.get("LGB_THREADS", 12)), verbose=-1, seed=2026)
        if a.objective == "lambdarank":
            params.update(lambdarank_truncation_level=a.trunc)
        oof = np.zeros(len(label), np.float32)
        for f in range(a.oof):
            trq = (fold != f) & haspos
            rows = trq[r]
            dtr = lgb.Dataset(np.asarray(X[rows]), label[rows], group=np.diff(ptr)[trq], feature_name=names, free_raw_data=True)
            m = lgb.train(params, dtr, num_boost_round=a.oof_rounds)
            te = np.flatnonzero(fold[r] == f)
            oof[te] = np.concatenate([m.predict(np.asarray(X[te[i:i + 2_000_000]]), num_threads=int(os.environ.get("LGB_THREADS", 12)))
                                      for i in range(0, len(te), 2_000_000)])
            log(f"[{a.name}] fold {f + 1}/{a.oof}: {int(trq.sum()):,} training queries, {len(te):,} rows scored out of fold")
            del dtr, m
        pdir = DATA / "preds" / a.name
        pdir.mkdir(parents=True, exist_ok=True)
        np.save(pdir / "rr_train.npy", oof)
        log(f"[{a.name}] out-of-fold scores of rr_train written ({a.oof} folds, {a.oof_rounds} rounds)")
        return

    if not a.predict_only:
        X, k = load(a.ver, "rr_train")
        ptr, label = k["ptr"], k["label"]
        nq = len(ptr) - 1
        n_tr = min(a.n_train, nq - a.n_valid)

        rowmask = np.ones(len(label), bool)                      # optional restrictions of the training rows
        if a.max_rank:
            rowmask &= column(X, a.rank_col) < a.max_rank
        if a.train_scen is not None:
            rowmask &= np.isin(column(X, "scen"), a.train_scen)

        def part(q0, q1, rng=None):
            sl = slice(ptr[q0], ptr[q1])
            m = rowmask[sl]
            r = np.repeat(np.arange(q1 - q0), np.diff(ptr[q0:q1 + 1]))
            cnt = np.bincount(r[m], minlength=q1 - q0)
            keep_q = np.bincount(r[m], weights=label[sl][m], minlength=q1 - q0) > 0     # queries with at least one positive
            rows = m & keep_q[r]
            y = label[sl][rows]
            Xp = np.asarray(X[sl][rows][:, cols] if len(cols) < len(FEATURES) else X[sl][rows])
            return Xp, y, cnt[keep_q]

        Xt, yt, gt = part(0, n_tr)
        Xv, yv, gv = part(nq - a.n_valid, nq)
        log(f"train: {len(gt):,} queries, {len(yt):,} rows, {yt.mean():.4f} positives · valid: {len(gv):,} queries, {len(yv):,} rows")
        cat = [names.index("scen")] if "scen" in names else []
        # v6 on: `scen` is numeric (7 ordered-enough values) so that the raw matrices can be freed after binning
        lowmem = a.ver[:2] >= "v6"
        dtr = lgb.Dataset(Xt, yt, group=gt, feature_name=names, categorical_feature="auto" if lowmem else cat,
                          free_raw_data=True)
        dva = lgb.Dataset(Xv, yv, group=gv, reference=dtr)
        if lowmem:
            dva.construct()                               # bins both; the raw float matrices can go (RAM)
        del Xt, Xv
        import gc
        gc.collect()
        params = dict(objective=a.objective, learning_rate=a.lr, num_leaves=a.leaves, min_data_in_leaf=a.min_leaf,
                      feature_fraction=0.8, bagging_fraction=0.8, bagging_freq=1, lambda_l2=10.0, max_bin=255,
                      num_threads=int(os.environ.get("LGB_THREADS", 12)), verbose=-1, metric="ndcg", eval_at=[50], seed=2026)
        if a.objective == "lambdarank":
            params.update(lambdarank_truncation_level=a.trunc)
        model = lgb.train(params, dtr, num_boost_round=a.rounds, valid_sets=[dva], valid_names=["valid"],
                          callbacks=[lgb.early_stopping(60), lgb.log_evaluation(50)])
        model.save_model(model_path, num_iteration=model.best_iteration)
        imp = sorted(zip(model.feature_importance("gain"), names), reverse=True)
        tot = sum(g for g, _ in imp) or 1
        log(f"best iteration {model.best_iteration}, valid ndcg@50 {model.best_score['valid']['ndcg@50']:.4f}")
        log("gain: " + ", ".join(f"{n} {g / tot:.1%}" for g, n in imp[:15]))
        (MODELS / f"{a.name}.json").write_text(json.dumps({"args": vars(a), "features": names, "best_iteration": model.best_iteration}, indent=1))
        del dtr, dva
    model = lgb.Booster(model_file=str(model_path))

    pops = {}
    for s in a.predict:
        X, k = load(a.ver, s)
        q = Queries(s)
        ptr, tid = k["ptr"], k["tid"]
        if len(ptr) - 1 != q.n or not (k["qid"] == q.qid).all():
            raise SystemExit(f"features of `{s}` are not aligned with its queries")
        pred = np.concatenate([model.predict(np.asarray(X[i:i + 2_000_000][:, cols] if len(cols) < len(FEATURES) else X[i:i + 2_000_000]),
                                             num_threads=12) for i in range(0, len(tid), 2_000_000)]) if len(tid) else np.zeros(0)
        if a.max_rank:
            rc = column(X, a.rank_col)
            below = rc >= a.max_rank
            pred[below] = -1e6 - rc[below]                       # not re-ranked: the order of the rank column is kept
        pdir = DATA / "preds" / a.name
        pdir.mkdir(parents=True, exist_ok=True)
        np.save(pdir / f"{s}.npy", pred.astype(np.float32))           # raw scores, for dc.ens
        r = np.repeat(np.arange(q.n), np.diff(ptr))
        o = np.lexsort((tid, -pred, r))
        mode = mode_of(s)
        if mode not in pops:
            pops[mode] = Base(mode).pop_order(400)
        tops, n_padded = pad_tops(q, ptr, tid[o], [load_cands("title_exact", q)[:2]], pops[mode])
        write_run(a.name, q, tops)
        log(f"[{a.name}] {s}: {q.n:,} queries, {n_padded:,} padded")


if __name__ == "__main__":
    main()
