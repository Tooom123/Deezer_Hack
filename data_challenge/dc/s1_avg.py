"""Average of several neural scorers (per-query z-scores, then mean) into one score per v8 row.

  python -m dc.s1_avg <out name> <name> <name> ...      -> data/nn/<out>/<set>.npy for the five sets
"""
import sys

import numpy as np

from dc.common import DATA, FEATS, Queries, hm, load_hidden, log, per_query

SETS = ("dev", "rr_train", "dev_uniform", "holdout", "test")


def zq(s, ptr):
    n = np.diff(ptr)
    r = np.repeat(np.arange(len(n)), n)
    ok = ~np.isnan(s)
    c = np.bincount(r, weights=ok, minlength=len(n))
    m = np.bincount(r, weights=np.where(ok, s, 0), minlength=len(n)) / np.maximum(c, 1)
    v = np.bincount(r, weights=np.where(ok, (s - m[r]) ** 2, 0), minlength=len(n)) / np.maximum(c, 1)
    return ((s - m[r]) / np.sqrt(v[r] + 1e-9)).astype(np.float32)


def main():
    out, names = sys.argv[1], sys.argv[2:]
    (DATA / "nn" / out).mkdir(parents=True, exist_ok=True)
    for s in SETS:
        ptr = np.load(FEATS / "v8" / f"{s}.keys.npz")["ptr"]
        z = np.mean([zq(np.load(DATA / "nn" / n / f"{s}.npy").astype(np.float64), ptr) for n in names], 0)
        np.save(DATA / "nn" / out / f"{s}.npy", z.astype(np.float32))
        log(f"[{out}] {s}: mean of {len(names)} scorers, {np.isnan(z).mean():.3f} without score")
        if s == "dev":
            k = np.load(FEATS / "v8" / "dev.keys.npz")
            q = Queries("dev")
            tid = k["tid"]
            r = np.repeat(np.arange(q.n), np.diff(ptr))
            o = np.lexsort((tid, -np.nan_to_num(z, nan=-1e9), r))
            nd, rc = per_query(ptr, tid[o], *load_hidden(q))
            m = q.n_seeds() > 0
            log(f"[{out}] dev alone (queries with a visible track): {hm(nd[m].mean(), rc[m].mean()):.4f}")


if __name__ == "__main__":
    main()
