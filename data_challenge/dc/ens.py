"""Blend several rankers scored on the same candidate rows (data/preds/<name>/<set>.npy, one score per feature row).

Scores are turned into within-query percentile ranks, then averaged with weights; top 50 padded like every run.
  uv run python -m dc.ens <run name> --ver v2 --models lgb_lr_v2:1 xgb_v2:1 cat_v2:1 [--sets dev dev_uniform holdout test]
"""
import argparse

import numpy as np

from dc.common import DATA, FEATS, Base, Queries, load_cands, log, mode_of, write_run
from dc.make_run import pad_tops


def pct_rank(pred, ptr):
    """Within-query rank in [0, 1] (1 = best), ties broken by order."""
    nq = len(ptr) - 1
    r = np.repeat(np.arange(nq), np.diff(ptr))
    o = np.lexsort((-pred, r))
    pos = np.empty(len(pred), np.float64)
    pos[o] = np.arange(len(pred)) - ptr[r[o]]
    n = np.maximum(np.diff(ptr)[r] - 1, 1)
    return 1.0 - pos / n


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("name")
    ap.add_argument("--ver", default="v2")
    ap.add_argument("--models", nargs="+", required=True, help="name:weight")
    ap.add_argument("--sets", nargs="*", default=["dev", "dev_uniform"])
    a = ap.parse_args()
    models = [(m.split(":")[0], float(m.split(":")[1]) if ":" in m else 1.0) for m in a.models]
    pops = {}
    for s in a.sets:
        k = np.load(FEATS / a.ver / f"{s}.keys.npz")
        ptr, tid = k["ptr"], k["tid"]
        q = Queries(s)
        assert len(ptr) - 1 == q.n and (k["qid"] == q.qid).all()
        blend = np.zeros(len(tid))
        for m, w in models:
            p = np.load(DATA / "preds" / m / f"{s}.npy")
            assert len(p) == len(tid), f"{m}/{s}: {len(p)} predictions for {len(tid)} rows"
            blend += w * pct_rank(p.astype(np.float64), ptr)
        r = np.repeat(np.arange(q.n), np.diff(ptr))
        o = np.lexsort((tid, -blend, r))
        mode = mode_of(s)
        if mode not in pops:
            pops[mode] = Base(mode).pop_order(400)
        tops, _ = pad_tops(q, ptr, tid[o], [load_cands("title_exact", q)[:2]], pops[mode])
        write_run(a.name, q, tops)
        log(f"[{a.name}] {s}: blend of {', '.join(f'{m}×{w:g}' for m, w in models)}")


if __name__ == "__main__":
    main()
