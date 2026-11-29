"""S5: tb_v2 re-ranker + learned-model scores read on the v8 rows (one change only).

Extra columns per candidate (value, rank inside the query's v8 rows; NaN when the candidate is not a v8 row):
  x_cknn_ens12_vote, x_cknn_ens12_item, s1_ens8.
On rr_train these scores were computed with the visible tracks for queries that are not genuine « titre seul », so they
are set to NaN for every replayed query (scen != 0): the trees learn them from the genuine title-only queries only.
  python -m dc.s5_xfeat build <set> ...      data/s5/feats3/<set>.npz -> data/s5/feats3x/<set>.npz
  python -m dc.s5_xfeat train <model> | run <model> <run> <set> ...   (dc.s5_title3 with these columns)
"""
import sys

import numpy as np

from dc import s5_title3 as T3
from dc.common import DATA, FEATS as FEATS_DIR, KEY, log

NAMES = ["x_cknn_ens12_vote", "x_cknn_ens12_item", "s1_ens8"]
EXTRA = [c for n in NAMES for c in (n, "rk_" + n)]


def build(sets):
    out = T3.S5 / "feats3x"
    out.mkdir(parents=True, exist_ok=True)
    for s in sets:
        z = np.load(T3.S5 / "feats3" / f"{s}.npz")
        D = {k: z[k] for k in z.files}
        k = np.load(FEATS_DIR / "v8" / f"{s}.keys.npz")
        vptr, vtid = k["ptr"], k["tid"]
        vq = np.repeat(np.arange(len(vptr) - 1), np.diff(vptr)).astype(np.int64)
        vk = vq * KEY + vtid
        fq = np.repeat(D["qi"], np.diff(D["ptr"])).astype(np.int64)
        fk = fq * KEY + D["tid"]
        o = np.argsort(vk)
        j = np.clip(np.searchsorted(vk[o], fk), 0, len(vk) - 1)
        hit = vk[o][j] == fk
        row = o[j]
        if s == "rr_train":
            hit &= np.repeat(D["scen"], np.diff(D["ptr"])) == 0
        X = np.full((len(fk), len(EXTRA)), np.nan, np.float32)
        for c, n in enumerate(NAMES):
            v = np.load(DATA / "nn" / n / f"{s}.npy").astype(np.float64)
            vv = np.nan_to_num(v, nan=-1e30)
            ordr = np.lexsort((-vv, vq))                       # within each query, best first
            rk = np.empty(len(v)); rk[ordr] = np.arange(len(v)) - vptr[vq[ordr]]
            X[hit, 2 * c] = v[row[hit]]
            X[hit, 2 * c + 1] = rk[row[hit]]
        D["X"] = np.c_[D["X"], X]
        np.savez(out / f"{s}.npz", **D)
        g = np.repeat(D["scen"], np.diff(D["ptr"])) == 0
        log(f"[s5x] {s}: {hit.sum():,} of {len(fk):,} candidate rows found among the v8 rows "
            f"({hit[g].mean():.2f} of the genuine title-only rows) · per query mean {np.add.reduceat(hit.astype(np.int64), D['ptr'][:-1])[D['scen'] == 0].mean():.0f}")


if __name__ == "__main__":
    T3.FEATS = T3.FEATS + EXTRA
    T3.FDIR = "feats3x"
    cmd = sys.argv[1]
    if cmd == "build":
        build(sys.argv[2:])
    elif cmd == "train":
        T3.train(sys.argv[2])
    elif cmd == "run":
        T3.make_run(sys.argv[2], sys.argv[3], sys.argv[4:])
