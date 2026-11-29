"""Second pass: list-context features (block `st`, appended by dc.feats9 with V9_RAW="px st").

A first-pass model has scored the candidate rows of every query (out of fold on rr_train: `dc.rerank --oof`, full
model elsewhere). A row-by-row ranker cannot see the rest of the list; these columns describe each candidate inside
the predicted list (idea and first measurements: the exploration session, explore/stack.py and stack3.py):
  st_z, st_rank, st_pr     first-pass score standardised inside the query, its rank, and the precision observed at
                           that rank on the out-of-fold rr_train scores (a rank -> probability curve)
  for the candidate's artist, album and work (same artist + normalised title): mass of st_pr carried by the other
  members, size, best standardised score, members in the top 50, the candidate's rank inside the group, best rank
  st_gap50                 standardised score minus the 50th score of the query
  st_cos_pseudo            cosine with the st_pr-weighted centroid of the 20 best predictions (collaborative embedding)
  st_dens4, st_dens16      sum over the other candidates j of st_pr_j * max(cos(c, j), 0)^4 (^16), over the sum of st_pr
  st_nn_p, st_nn5_p        largest st_pr_j * cos(c, j); mean st_pr of the 5 nearest candidates

  python -m dc.stack_feats [sets...]      env: ST_P1 (p1/lr: data/<ST_P1>/<set>.npy), ST_NAME (st), NN_VER (v8), DC_PROCS
  rr_train must come first: it fixes the rank -> precision curve (data/extra/<ST_NAME>/prec.npy).
"""
import multiprocessing as mp
import os
import sys

import numpy as np

from dc.common import DATA, FEATS, log

P1 = os.environ.get("ST_P1", "p1/lr")
NAME = os.environ.get("ST_NAME", "st")
VER = os.environ.get("NN_VER", "v8")
GROUPS = ("art", "alb", "work")
NEW = (["st_z", "st_rank", "st_pr"]
       + [f"st_{g}_{c}" for g in GROUPS for c in ("mass_others", "n", "maxz", "top50", "rank_in", "best_rank")]
       + ["st_gap50", "st_cos_pseudo", "st_dens4", "st_dens16", "st_nn_p", "st_nn5_p"])
G = {}
KEYG = np.int64(1) << 32


def group_feats(code, tid, qi, z, pr, rank):
    c = code[tid].astype(np.int64)
    c = np.where(c < 0, -(tid.astype(np.int64) + 2), c)             # unknown group: the candidate alone
    g = qi * KEYG + (c + (np.int64(1) << 30))
    u, inv = np.unique(g, return_inverse=True)
    mass = np.bincount(inv, weights=pr)
    n = np.bincount(inv)
    mx = np.full(len(u), -np.inf)
    np.maximum.at(mx, inv, z)
    br = np.full(len(u), np.inf)
    np.minimum.at(br, inv, rank)
    top = np.bincount(inv, weights=(rank < 50).astype(np.float64))
    oo = np.lexsort((rank, inv))
    first = np.r_[0, np.flatnonzero(np.diff(inv[oo])) + 1]
    start = np.repeat(first, np.diff(np.r_[first, len(oo)]))
    rin = np.empty(len(z), np.int64)
    rin[oo] = np.arange(len(oo)) - start
    return [mass[inv] - pr, n[inv], mx[inv], top[inv], rin, br[inv]]


def chunk(lo_hi):
    ptr, tid, pr, rank, cf, cfn = G["ptr"], G["tid"], G["pr"], G["rank"], G["cf"], G["cfn"]
    lo, hi = lo_hi
    out = np.full((ptr[hi] - ptr[lo], 5), np.nan, np.float32)
    for i in range(lo, hi):
        a, e = ptr[i], ptr[i + 1]
        t = tid[a:e]
        has = np.where(cfn[t] > 0)[0]
        if len(has) < 8:
            continue
        o = np.argsort(t[has])
        V = np.empty((len(has), 128), np.float32)
        V[o] = cf[t[has][o]].astype(np.float32)
        V /= cfn[t[has]][:, None]
        p = pr[a:e][has].astype(np.float32)
        rk = rank[a:e][has]
        top = rk < 20
        row = has + (a - ptr[lo])
        if top.any():
            c = (V[top] * p[top][:, None]).sum(0)
            c /= max(float(np.linalg.norm(c)), 1e-9)
            out[row, 0] = V @ c
        C = V @ V.T
        np.fill_diagonal(C, 0.0)
        Cp = np.maximum(C, 0)
        tot = max(float(p.sum()), 1e-9)
        out[row, 1] = (Cp ** 4) @ p / tot
        out[row, 2] = (Cp ** 16) @ p / tot
        out[row, 3] = (C * p[None, :]).max(1)
        nn = np.argpartition(-C, 5, axis=1)[:, :5]
        out[row, 4] = p[nn].mean(1)
    return out


def build(set_name):
    k = np.load(FEATS / VER / f"{set_name}.keys.npz")
    ptr, tid = k["ptr"], k["tid"]
    nq = len(ptr) - 1
    s = np.load(DATA / P1 / f"{set_name}.npy").astype(np.float64)
    assert len(s) == len(tid), f"{P1}/{set_name}: {len(s)} scores for {len(tid)} rows"
    s = np.where(s < -1e20, np.nan, s)
    qi = np.repeat(np.arange(nq), np.diff(ptr)).astype(np.int64)
    v = np.nan_to_num(s, nan=-1e30)
    o = np.lexsort((-v, qi))
    rank = np.empty(len(s), np.int64)
    rank[o] = np.arange(len(s)) - ptr[qi[o]]
    cnt = np.maximum(np.bincount(qi, minlength=nq), 1)
    mean = np.bincount(qi, weights=v, minlength=nq) / cnt
    sd = np.sqrt(np.bincount(qi, weights=(v - mean[qi]) ** 2, minlength=nq) / cnt) + 1e-9
    z = (v - mean[qi]) / sd[qi]
    out_dir = DATA / "extra" / NAME
    out_dir.mkdir(parents=True, exist_ok=True)
    if set_name == "rr_train":                                  # rank -> precision curve, from out-of-fold scores only
        y = k["label"].astype(np.float64)
        prec = np.bincount(np.minimum(rank, 999), weights=y, minlength=1000) / np.maximum(np.bincount(np.minimum(rank, 999), minlength=1000), 1)
        np.save(out_dir / "prec.npy", prec)
        log(f"[{NAME}] precision of the first pass by rank on rr_train (out of fold): " + ", ".join(f"@{r + 1} {prec[r]:.3f}" for r in (0, 9, 24, 49, 74, 99, 199)))
    prec = np.load(out_dir / "prec.npy")
    pr = prec[np.minimum(rank, 999)]
    cols = [z, rank, pr]
    md = DATA / "meta"
    for gname, code in (("art", np.load(md / "artist.npy")), ("alb", np.load(md / "album.npy")), ("work", np.load(md / "work.npy"))):
        cols += group_feats(code, tid, qi, z, pr, rank)
    z50 = np.zeros(nq)
    m50 = rank == 49
    z50[qi[m50]] = z[m50]
    cols.append(z - z50[qi])
    if "cf" not in G:
        G["cf"], G["cfn"] = np.load(md / "cf.npy"), np.load(md / "cf_norm.npy")
    G.update(ptr=ptr, tid=tid, pr=pr, rank=rank)
    step = 100
    with mp.get_context("fork").Pool(int(os.environ.get("DC_PROCS", 5))) as pool:
        parts = pool.map(chunk, [(i, min(i + step, nq)) for i in range(0, nq, step)], chunksize=4)
    E = np.concatenate([np.stack(cols, 1).astype(np.float32), np.concatenate(parts)], 1)
    assert E.shape[1] == len(NEW)
    np.save(out_dir / f"{set_name}.npy", E)
    msg = f"[{NAME}] {set_name}: {nq:,} queries, {len(E):,} rows, {len(NEW)} columns"
    if "label" in k.files and k["label"].any():
        y = k["label"]
        msg += " · mean on hidden / other rows: " + ", ".join(
            f"{n} {np.nanmean(E[y == 1, j]):.3g}/{np.nanmean(E[y == 0, j]):.3g}" for j, n in enumerate(NEW) if n in ("st_work_maxz", "st_alb_maxz", "st_art_mass_others", "st_dens4", "st_nn_p", "st_cos_pseudo"))
    log(msg)


if __name__ == "__main__":
    for s in sys.argv[1:]:
        build(s)
