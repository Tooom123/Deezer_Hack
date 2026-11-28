"""Train second-stage rankers on Modal (big RAM / GPU) from the feature matrices uploaded to the volume.

Only numeric feature matrices (data/feats/<ver>/*.X.npy, *.keys.npz: integer ids and labels) are on the volume.
Each job trains on rr_train (first n_train queries with a positive; early stopping on the last n_valid queries,
exactly like dc.rerank), then writes one prediction per candidate row for every other set to /vol/preds/<name>/.

  uv run --with modal modal run dc/modal_rank.py --name xgb_v2 --kind xgb
  uv run --with modal modal run dc/modal_rank.py --name cat_v2 --kind cat
  uv run --with modal modal run dc/modal_rank.py --name lgb_v2_s1 --kind lgb --seed 1
Then:  uv run --with modal modal volume get deezcovery-dc /preds/<name> ../data/preds/   and dc.ens.
Budget: every function has a hard timeout; costs are logged in submissions/LOG.md (cap 30 EUR for the whole challenge).
"""
import json
import time

import modal

app = modal.App("deezcovery-dc")
vol = modal.Volume.from_name("deezcovery-dc", create_if_missing=True)
image = modal.Image.debian_slim(python_version="3.12").pip_install(
    "numpy==2.3.5", "lightgbm==4.6.0", "xgboost==3.1.2", "catboost==1.2.8")
SETS = ("dev", "dev_uniform", "holdout", "test")


def groups(ptr, label, q0, q1):
    """Rows and group sizes of the queries [q0, q1) that have at least one positive (as dc.rerank)."""
    import numpy as np
    cnt = np.diff(ptr[q0:q1 + 1])
    lab = label[ptr[q0]:ptr[q1]].astype(np.int64)
    r = np.repeat(np.arange(q1 - q0), cnt)
    has = np.bincount(r, weights=lab, minlength=q1 - q0) > 0
    rows = np.repeat(has, cnt)
    return ptr[q0] + np.where(rows)[0], cnt[has]


def load_matrix(ver, s, extra=()):
    """Feature matrix of a set: the single .X.npy when present, else its chunked column blocks (dc.modal_push);
    `extra` blocks (ver, c0, c1) are appended on the right."""
    import glob
    import os

    import numpy as np

    def block(v, tag):
        parts = sorted(glob.glob(f"/vol/feats/{v}/{s}.{tag}/part_*.npz"))
        return np.concatenate([np.load(p)["x"] for p in parts])
    f = f"/vol/feats/{ver}/{s}.X.npy"
    if os.path.exists(f):
        X = np.load(f)
    else:
        tags = sorted(os.path.basename(d).split(".")[-1] for d in glob.glob(f"/vol/feats/{ver}/{s}.c*-*"))
        X = np.concatenate([block(ver, t) for t in tags], axis=1)
    for v, c0, c1 in extra:
        X = np.concatenate([X, block(v, f"c{c0}-{c1}")], axis=1)
    return X


def train_and_predict(name, kind, ver, n_train, n_valid, seed, params):
    import numpy as np
    t0 = time.time()
    extra = [tuple(e) for e in params.pop("extra", [])]
    X = load_matrix(ver, "rr_train", extra)
    k = np.load(f"/vol/feats/{ver}/rr_train.keys.npz")
    ptr, label = k["ptr"], k["label"]
    nq = len(ptr) - 1
    n_tr = min(n_train, nq - n_valid)
    rt, gt = groups(ptr, label, 0, n_tr)
    rv, gv = groups(ptr, label, nq - n_valid, nq)
    Xt, yt, Xv, yv = np.asarray(X[rt]), label[rt], np.asarray(X[rv]), label[rv]
    scen_col = params.pop("scen_col", 23)
    info = {"name": name, "kind": kind, "train_rows": int(len(yt)), "train_queries": int(len(gt))}
    if kind == "lgb":
        import lightgbm as lgb
        p = dict(objective="lambdarank", learning_rate=0.05, num_leaves=255, min_data_in_leaf=100, feature_fraction=0.8,
                 bagging_fraction=0.8, bagging_freq=1, lambda_l2=10.0, num_threads=0, verbose=-1, metric="ndcg",
                 eval_at=[50], seed=seed, lambdarank_truncation_level=120)
        p.update(params)
        dtr = lgb.Dataset(Xt, yt, group=gt, categorical_feature=[scen_col])
        dva = lgb.Dataset(Xv, yv, group=gv, reference=dtr)
        m = lgb.train(p, dtr, 4000, valid_sets=[dva], callbacks=[lgb.early_stopping(80), lgb.log_evaluation(100)])
        info.update(best_iteration=m.best_iteration, valid_ndcg50=m.best_score["valid"]["ndcg@50"])
        predict = lambda A: m.predict(A, num_iteration=m.best_iteration)
    elif kind == "xgb":
        import xgboost as xgb
        qt = np.repeat(np.arange(len(gt)), gt); qv = np.repeat(np.arange(len(gv)), gv)
        dtr = xgb.DMatrix(Xt, yt, qid=qt); dva = xgb.DMatrix(Xv, yv, qid=qv)
        p = dict(objective="rank:ndcg", eval_metric="ndcg@50", tree_method="hist", device="cuda", eta=0.05,
                 max_depth=8, min_child_weight=50, subsample=0.8, colsample_bytree=0.8, reg_lambda=10.0,
                 lambdarank_pair_method="topk", lambdarank_num_pair_per_sample=50, seed=seed)
        p.update(params)
        m = xgb.train(p, dtr, 4000, evals=[(dva, "valid")], early_stopping_rounds=80, verbose_eval=100)
        info.update(best_iteration=m.best_iteration, valid_ndcg50=float(m.best_score))
        predict = lambda A: m.predict(xgb.DMatrix(A), iteration_range=(0, m.best_iteration + 1))
    elif kind == "cat":
        from catboost import CatBoostRanker, Pool
        qt = np.repeat(np.arange(len(gt)), gt); qv = np.repeat(np.arange(len(gv)), gv)
        p = dict(loss_function="YetiRank", eval_metric="NDCG:top=50", iterations=4000, learning_rate=0.08, depth=8,
                 task_type="GPU", random_seed=seed, od_type="Iter", od_wait=80, verbose=100)
        p.update(params)
        m = CatBoostRanker(**p)
        m.fit(Pool(Xt, yt, group_id=qt), eval_set=Pool(Xv, yv, group_id=qv), use_best_model=True)
        info.update(best_iteration=int(m.get_best_iteration()), valid_ndcg50=float(m.get_best_score()["validation"]["NDCG:top=50;type=Base"]))
        predict = lambda A: m.predict(A)
    else:
        raise ValueError(kind)
    info["train_seconds"] = round(time.time() - t0)
    import os
    os.makedirs(f"/vol/preds/{name}", exist_ok=True)
    for s in SETS:
        A = load_matrix(ver, s, extra)
        out = np.concatenate([predict(np.asarray(A[i:i + 2_000_000])) for i in range(0, len(A), 2_000_000)]).astype(np.float32)
        np.save(f"/vol/preds/{name}/{s}.npy", out)
    info["total_seconds"] = round(time.time() - t0)
    with open(f"/vol/preds/{name}/info.json", "w") as f:
        json.dump(info, f)
    vol.commit()
    return info


@app.function(image=image, volumes={"/vol": vol}, cpu=16.0, memory=98304, timeout=3600)
def run_cpu(name, kind, ver, n_train, n_valid, seed, params):
    return train_and_predict(name, kind, ver, n_train, n_valid, seed, params)


@app.function(image=image, volumes={"/vol": vol}, gpu="L40S", cpu=8.0, memory=98304, timeout=3600)
def run_gpu(name, kind, ver, n_train, n_valid, seed, params):
    return train_and_predict(name, kind, ver, n_train, n_valid, seed, params)


@app.local_entrypoint()
def main(name: str, kind: str = "lgb", ver: str = "v2", n_train: int = 27000, n_valid: int = 3000, seed: int = 2026,
         params: str = "{}"):
    fn = run_gpu if kind in ("xgb", "cat") else run_cpu
    t = time.time()
    info = fn.remote(name, kind, ver, n_train, n_valid, seed, json.loads(params))
    info["wall_seconds"] = round(time.time() - t)
    print(json.dumps(info))
