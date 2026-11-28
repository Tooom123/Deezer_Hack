"""EASE (Steck 2019) item-item model on the N most frequent tracks, computed on a large GPU: re-ranker features AND a
candidate generator, for a sweep of lambdas.

B = I - P / diag(P) with P = (X'X + lambda I)^-1, X = base `val` playlists x top-N tracks (binary). A track's score
for a query is the sum of B[seed, track] over the visible tracks inside the top N.
Base `val` only, so rr_train / dev / holdout rows are leak-free; the same matrix scores the test queries.

  python -m dc.ease        env: EASE_N (70000), EASE_LAMBDAS ("100 300 1000 3000"), EASE_TOP (300), NN_VER (v8), NN_SETS
  for each lambda L, name = ease_l<L>:
  -> data/nn/<name>/<set>.npy          one float32 score per v8 feature row (NaN outside the top N or without seed)
  -> data/cands/<name>/<set>.parquet   its own EASE_TOP best tracks per query (qid, tid, score), seeds excluded
"""
import os

import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq
import torch

from dc.common import CANDS, DATA, FEATS, Base, Queries, load_hidden, log, per_query, hm, real_ceiling

N = int(os.environ.get("EASE_N", 70000))
LAMS = [float(x) for x in os.environ.get("EASE_LAMBDAS", "100 300 1000 3000").split()]
TOP = int(os.environ.get("EASE_TOP", 300))
VER = os.environ.get("NN_VER", "v8")
SETS = os.environ.get("NN_SETS", "dev rr_train dev_uniform holdout test").split()
dev = torch.device("cuda")


def gram(base, col):
    """X'X over the top-N columns, accumulated by blocks of playlists on the GPU."""
    seq = np.asarray(base.seq)
    c = col[seq]
    rows = np.repeat(np.arange(base.n_rows), base.lens)
    keep = c >= 0
    rows, c = rows[keep], c[keep]
    G = torch.zeros(N, N, device=dev)
    step = 16384
    bounds = np.searchsorted(rows, np.arange(0, base.n_rows + step, step))
    for b in range(len(bounds) - 1):
        lo, hi = bounds[b], bounds[b + 1]
        if lo == hi:
            continue
        Xc = torch.zeros(step, N, device=dev)
        Xc[torch.from_numpy(rows[lo:hi] - b * step).to(dev), torch.from_numpy(c[lo:hi].astype(np.int64)).to(dev)] = 1.0
        G.addmm_(Xc.t(), Xc)
        del Xc
    return G


def run_set(B, col, top, q, ptr, tid):
    """Scores of the v8 rows and the model's own TOP candidates, for one query set."""
    out = np.full(len(tid), np.nan, np.float32)
    cc = np.where((tid >= 0) & (tid < len(col)), col[np.clip(tid, 0, len(col) - 1)], -1)
    cq, ct, cs_ = [], [], []
    for lo in range(0, q.n, 1024):
        hi = min(lo + 1024, q.n)
        S = torch.zeros(hi - lo, N, device=dev)
        any_seed = np.zeros(hi - lo, bool)
        for i in range(lo, hi):
            s = q.seeds(i)
            s = s[(s >= 0) & (s < len(col))]
            cs = col[s]
            cs = cs[cs >= 0]
            if len(cs):
                S[i - lo, torch.from_numpy(cs.astype(np.int64)).to(dev)] = 1.0
                any_seed[i - lo] = True
        Y = S @ B
        a, b = ptr[lo], ptr[hi]
        r = np.repeat(np.arange(lo, hi), np.diff(ptr[lo:hi + 1])) - lo
        c = cc[a:b]
        ok = (c >= 0) & any_seed[r]
        o = out[a:b]
        o[ok] = Y[torch.from_numpy(r[ok]).to(dev), torch.from_numpy(c[ok].astype(np.int64)).to(dev)].cpu().numpy()
        Y.masked_fill_(S > 0, float("-inf"))                    # never propose a visible track
        v, j = torch.topk(Y, TOP, dim=1)
        v, j = v.cpu().numpy(), j.cpu().numpy()
        m = any_seed[:, None] & np.isfinite(v)
        cq.append(np.repeat(q.qid[lo:hi], m.sum(1)))
        ct.append(top[j[m]].astype(np.int32))
        cs_.append(v[m].astype(np.float32))
    return out, np.concatenate(cq), np.concatenate(ct), np.concatenate(cs_)


def main():
    base = Base("val")
    top = np.argsort(-base.freq, kind="stable")[:N]
    col = np.full(base.n_items, -1, np.int32)
    col[top] = np.arange(N, dtype=np.int32)
    log(f"[ease] top {N:,} tracks cover {base.freq[top].sum() / base.freq.sum():.1%} of the occurrences; lambdas {LAMS}")
    G = gram(base, col).cpu()                                  # kept in RAM: the GPU only holds one factorisation at a time
    torch.cuda.empty_cache()
    log("[ease] gram done")
    keys = {s: np.load(FEATS / VER / f"{s}.keys.npz") for s in SETS}
    for lam in LAMS:
        name = f"ease_l{lam:g}"
        A = G.to(dev)
        A.diagonal().add_(lam)
        Lc = torch.linalg.cholesky(A)
        del A
        torch.cuda.empty_cache()
        P = torch.cholesky_inverse(Lc)
        del Lc
        torch.cuda.empty_cache()
        d = P.diagonal().clone()
        P.div_(-d[None, :])                                    # B[i, j] = -P[i, j] / P[j, j]
        P.diagonal().zero_()
        log(f"[{name}] inverse done")
        (DATA / "nn" / name).mkdir(parents=True, exist_ok=True)
        (CANDS / name).mkdir(parents=True, exist_ok=True)
        for s in SETS:
            q = Queries(s)
            k = keys[s]
            assert len(k["ptr"]) - 1 == q.n and (k["qid"] == q.qid).all()
            sc, cq, ct, cs = run_set(P, col, top, q, k["ptr"], k["tid"])
            np.save(DATA / "nn" / name / f"{s}.npy", sc)
            pq.write_table(pa.table({"qid": cq, "tid": ct, "score": cs}), CANDS / name / f"{s}.parquet", compression="zstd")
            msg = f"[{name}] {s}: {len(sc):,} rows ({np.isnan(sc).mean():.3f} without score), {len(cq):,} own candidates"
            if s == "dev":
                hid = load_hidden(q)
                r = np.repeat(np.arange(q.n), np.diff(k["ptr"]))
                o = np.lexsort((k["tid"], -np.nan_to_num(sc, nan=-1e9), r))
                nd, rc = per_query(k["ptr"], k["tid"][o], *hid)
                m = q.n_seeds() > 0
                idx = q.index_of(cq)                               # own candidates, already grouped by query and sorted
                cptr = np.zeros(q.n + 1, np.int64)
                np.cumsum(np.bincount(idx, minlength=q.n), out=cptr[1:])
                ceil = real_ceiling([(cptr, ct)], *hid, Ns=(50, TOP))
                msg += (f" · order alone over the v8 rows: score {hm(nd[m].mean(), rc[m].mean()):.4f} ndcg {nd[m].mean():.4f} "
                        f"recall {rc[m].mean():.4f} · own candidates, real ceiling @50 {ceil[50].mean():.4f} @{TOP} {ceil[TOP].mean():.4f}")
            log(msg)
        del P
        torch.cuda.empty_cache()


if __name__ == "__main__":
    main()
