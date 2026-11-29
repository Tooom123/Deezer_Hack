"""S2 (listwise neural re-ranker), step 1: per-query tensors of the top-K candidates of the first pass.

For every set, the K best v8 rows of each query by the first-pass score (data/p1/lr/<set>.npy: lambdarank v9p, out of
fold on rr_train, full model elsewhere) with their v9p features turned into [-1, 1] by a quantile transform fitted on
the top-K rows of rr_train (missing values -> 0 plus a missing flag), the first-pass score as a z-score inside the
query and the rank, the candidate tids, labels, the last visible tracks (<= 25) and the scenario.

  python -m dc.s2_prep [sets...]      env: S2_K (256), S2_DEV (cuda:1), S2_VER (v9p); rr_train first (fits the transform)
Writes data/s2/k<K>/<set>.{X,rows,tid,label}.npy (X float16 [nq, K, F]), <set>.{seeds,scen}.npy, knots.npz
"""
import os
import sys

import numpy as np
import torch

from dc.common import DATA, FEATS, Queries, log

K = int(os.environ.get("S2_K", "256"))
DEV = os.environ.get("S2_DEV", "cuda:1")
VER = os.environ.get("S2_VER", "v9p")                       # feature matrix (v9w = v9p + st prf tk)
NSEED = 25
NKNOT = 1001
EXTRA = os.environ.get("S2_NN", "").split()                  # extra per-row scores: data/nn/<name>/<set>.npy
TAG = os.environ.get("S2_TAG", "")
RAWB = os.environ.get("S2_RAW", "").split()
P1 = os.environ.get("S2_P1", "p1/lr")                         # first-pass scores data/<P1>/<set>.npy
OUT = DATA / "s2" / ((f"k{K}" if VER == "v9p" else f"k{K}_{VER}") + (f"_{TAG}" if TAG else ""))


def topk_rows(ptr, p1):
    nq = len(ptr) - 1
    r = np.repeat(np.arange(nq), np.diff(ptr))
    v = np.where(np.isfinite(p1), p1, -1e30)
    o = np.lexsort((-v, r))
    pos = np.arange(len(o)) - ptr[r[o]]
    keep = pos < K
    rows = np.full((nq, K), -1, np.int64)
    rows[r[o][keep], pos[keep]] = o[keep]
    cnt = np.maximum(np.diff(ptr), 1)
    mean = np.bincount(r, weights=v, minlength=nq) / cnt
    sd = np.sqrt(np.bincount(r, weights=(v - mean[r]) ** 2, minlength=nq) / cnt) + 1e-9
    z = ((v - mean[r]) / sd[r]).astype(np.float32)
    return rows, z


def fit_knots(Xs):
    """Xs: sample [n, F] float32 (nan = missing). Returns per-column (xs, ys) padded to NKNOT, and the missing mask."""
    F = Xs.shape[1]
    xs = np.zeros((F, NKNOT), np.float32)
    ys = np.zeros((F, NKNOT), np.float32)
    nanfrac = np.isnan(Xs).mean(0)
    lv = np.linspace(0, 1, NKNOT)
    for j in range(F):
        c = Xs[:, j]
        c = c[~np.isnan(c)]
        if len(c) == 0:
            xs[j] = np.arange(NKNOT); ys[j] = 0.5; continue
        q = np.quantile(c.astype(np.float64), lv)
        u, inv = np.unique(q, return_inverse=True)
        lvl = np.bincount(inv, weights=lv) / np.bincount(inv)
        if len(u) == 1:
            u = np.array([u[0], u[0] + 1e-6]); lvl = np.array([0.5, 0.5])
        n = len(u)
        # pad by repeating the last knot slightly above (keeps xs increasing for searchsorted)
        xs[j, :n] = u; ys[j, :n] = lvl
        xs[j, n:] = u[-1] + (np.arange(1, NKNOT - n + 1) * 1e-3 * max(abs(u[-1]), 1.0)); ys[j, n:] = lvl[-1]
    return xs, ys, nanfrac


def transform(X, xs, ys, flag_cols):
    """X torch float32 [n, F] on GPU -> [n, F + len(flag_cols)] in [-1, 1]."""
    n, F = X.shape
    nan = torch.isnan(X)
    Xc = torch.nan_to_num(X, nan=0.0, posinf=3e38, neginf=-3e38)
    out = torch.empty((n, F), device=X.device)
    for j in range(F):
        x = Xc[:, j].contiguous()
        k = xs[j]
        i = torch.searchsorted(k, x).clamp(1, NKNOT - 1)
        x0, x1 = k[i - 1], k[i]
        y0, y1 = ys[j][i - 1], ys[j][i]
        t = ((x - x0) / (x1 - x0).clamp_min(1e-12)).clamp(0, 1)
        out[:, j] = y0 + t * (y1 - y0)
    out = out * 2 - 1
    out[nan] = 0.0
    return torch.cat([out, nan[:, flag_cols].float()], 1)


def build(s):
    X = np.load(FEATS / VER / f"{s}.X.npy", mmap_mode="r")
    k = np.load(FEATS / VER / f"{s}.keys.npz")
    ptr, tid = k["ptr"], k["tid"]
    # holdout / lock / test labels are never read (holdout is opened only by the orchestrator)
    label = k["label"] if ("label" in k.files and s in ("rr_train", "dev", "dev_uniform")) else np.zeros(len(tid), np.int8)
    q = Queries(s)
    assert len(ptr) - 1 == q.n and (k["qid"] == q.qid).all()
    p1 = np.load(DATA / P1 / f"{s}.npy").astype(np.float64)
    assert len(p1) == len(tid)
    rows, z = topk_rows(ptr, p1)
    nq = q.n
    E = None
    if EXTRA:                                                     # raw score and its z-score inside the query
        from dc.feats9 import zscore
        rq = np.repeat(np.arange(len(ptr) - 1), np.diff(ptr))
        cols = []
        for n in EXTRA:
            v = np.load(DATA / "nn" / n / f"{s}.npy").astype(np.float64)
            cols += [v.astype(np.float32), zscore(v, rq, len(ptr) - 1)]
        E = np.stack(cols, 1)
    for b in RAWB:                                                # ready-made column blocks data/extra/<b>/<set>.npy
        Z = np.load(DATA / "extra" / b / f"{s}.npy").astype(np.float32)
        E = Z if E is None else np.concatenate([E, Z], 1)
    if E is not None:
        assert len(E) == len(tid)

    def getX(idx):
        A = np.asarray(X[idx], np.float32)
        return np.concatenate([A, E[idx]], 1) if E is not None else A
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "p1.txt").write_text(P1)
    if s == "rr_train":
        rng = np.random.default_rng(0)
        sq = np.sort(rng.choice(nq, 8000, replace=False))
        rr = rows[sq].ravel(); rr = np.sort(rr[rr >= 0])
        Xs = getX(rr)
        xs, ys, nanfrac = fit_knots(Xs)
        flag_cols = np.flatnonzero(nanfrac > 0.001)
        np.savez(OUT / "knots.npz", xs=xs, ys=ys, nanfrac=nanfrac, flag_cols=flag_cols)
        log(f"[s2_prep] knots fitted on {len(rr):,} rows; {len(flag_cols)} columns with missing values")
    kn = np.load(OUT / "knots.npz")
    xs_t = torch.tensor(kn["xs"], device=DEV); ys_t = torch.tensor(kn["ys"], device=DEV)
    flag_cols = torch.tensor(kn["flag_cols"], device=DEV)
    F = X.shape[1] + (E.shape[1] if E is not None else 0) + len(kn["flag_cols"]) + 2
    Xo = np.lib.format.open_memmap(OUT / f"{s}.X.npy", mode="w+", dtype=np.float16, shape=(nq, K, F))
    step = 4000
    for a in range(0, nq, step):
        b = min(a + step, nq)
        rw = rows[a:b].ravel()
        ok = rw >= 0
        srt = np.sort(rw[ok])
        Xa = getX(srt)
        pos = np.searchsorted(srt, rw[ok])
        Xg = torch.tensor(Xa, device=DEV)[torch.tensor(pos, device=DEV)]
        T = transform(Xg, xs_t, ys_t, flag_cols)
        zz = torch.tensor(np.clip(z[rw[ok]], -6, 12) / 4, device=DEV)[:, None]
        rk = torch.tensor((np.arange(len(rw)) % K)[ok] / K * 2 - 1, device=DEV, dtype=torch.float32)[:, None]
        full = torch.zeros((len(rw), F), device=DEV)
        full[torch.tensor(np.flatnonzero(ok), device=DEV)] = torch.cat([T, zz.float(), rk], 1)
        Xo[a:b] = full.view(b - a, K, F).half().cpu().numpy()
    Xo.flush()
    np.save(OUT / f"{s}.rows.npy", rows)
    np.save(OUT / f"{s}.tid.npy", np.where(rows >= 0, tid[np.maximum(rows, 0)], -1).astype(np.int32))
    np.save(OUT / f"{s}.label.npy", np.where(rows >= 0, label[np.maximum(rows, 0)], 0).astype(np.int8))
    seeds = np.full((nq, NSEED), -1, np.int32)
    for i in range(nq):
        sd = q.seeds(i)[-NSEED:]
        if len(sd):
            seeds[i, NSEED - len(sd):] = sd                     # right-aligned: last visible track at the end
    np.save(OUT / f"{s}.seeds.npy", seeds)
    np.save(OUT / f"{s}.scen.npy", q.scen.astype(np.int8))
    lab_all = np.bincount(np.repeat(np.arange(nq), np.diff(ptr)), weights=label, minlength=nq)
    lab_k = np.where(rows >= 0, label[np.maximum(rows, 0)], 0).sum(1)
    log(f"[s2_prep] {s}: {nq:,} queries, K={K}, F={F}; positives in top-K {lab_k.sum():,.0f} of {lab_all.sum():,.0f} in all rows")


if __name__ == "__main__":
    for s in sys.argv[1:]:
        build(s)
