"""O5: dense playlist neighbourhood. Every base playlist gets an embedding (mean of the unit collaborative embeddings
of its tracks: whole playlist, and its first 10 tracks only); a query = mean over its visible tracks. The K most
similar base playlists vote for their tracks (for the "first 10" index: only the tracks after position 10).
Unlike the overlap neighbourhood, two playlists can be neighbours without sharing a single track id.

  bash explore/run.sh explore.softknn build        # playlist embeddings of base `val` -> data/explore/softknn/
  bash explore/run.sh explore.softknn bench        # features on the bench rows + precision of its own top 50 outside the candidates
"""
import sys

import numpy as np

from dc.common import DATA, KEY, Base, log
from explore.xc import X

OUT = X / "softknn"
OUT.mkdir(parents=True, exist_ok=True)
K = 400


def build(mode="val"):
    base = Base(mode)
    cf = np.load(DATA / "meta" / "cf.npy", mmap_mode="r")
    cfn = np.load(DATA / "meta" / "cf_norm.npy")
    n = base.n_rows
    E = np.lib.format.open_memmap(OUT / f"{mode}_full.npy", mode="w+", dtype=np.float16, shape=(n, 128))
    F = np.lib.format.open_memmap(OUT / f"{mode}_first10.npy", mode="w+", dtype=np.float16, shape=(n, 128))
    step = 15000
    for r0 in range(0, n, step):
        r1 = min(r0 + step, n)
        a, b = base.indptr[r0], base.indptr[r1]
        t = np.asarray(base.seq[a:b])
        nz = cfn[t] > 0
        v = np.zeros((len(t), 128), np.float32)
        v[nz] = cf[np.sort(t[nz])].astype(np.float32)[np.argsort(np.argsort(t[nz]))] / cfn[t[nz]][:, None]
        starts = (base.indptr[r0:r1] - a).astype(np.int64)
        lens = base.lens[r0:r1]
        ok = lens > 0
        s = np.zeros((r1 - r0, 128), np.float32)
        s[ok] = np.add.reduceat(v, starts[ok], axis=0)
        pos = np.arange(len(t)) - np.repeat(starts, lens)
        v[pos >= 10] = 0
        f = np.zeros((r1 - r0, 128), np.float32)
        f[ok] = np.add.reduceat(v, starts[ok], axis=0)
        for M, x in ((E, s), (F, f)):
            nrm = np.linalg.norm(x, axis=1, keepdims=True)
            M[r0:r1] = (x / np.maximum(nrm, 1e-9)).astype(np.float16)
        if (r0 // step) % 10 == 0:
            log(f"   {r1:,}/{n:,} playlists")
    E.flush(); F.flush()
    log("playlist embeddings written")


def query_emb(q, cf, cfn, last=0):
    Q = np.zeros((q.n, 128), np.float32)
    for i in range(q.n):
        s = q.seeds(i)
        if last:
            s = s[-last:]
        s = s[cfn[s] > 0]
        if len(s):
            v = (cf[np.sort(s)].astype(np.float32) / cfn[np.sort(s)][:, None]).sum(0)
            Q[i] = v / max(np.linalg.norm(v), 1e-9)
    return Q


def neighbours(Q, E, k=K, chunk=64, rows=600_000):
    """Top-k base rows of every query by cosine: (idx [nq, k], sim [nq, k]). E is a float16 memmap, read by blocks."""
    nq = len(Q)
    best_s = np.full((nq, k), -1.0, np.float32)
    best_i = np.zeros((nq, k), np.int64)
    for r0 in range(0, len(E), rows):
        Eb = np.asarray(E[r0:r0 + rows], np.float32)
        for c0 in range(0, nq, chunk):
            S = Q[c0:c0 + chunk] @ Eb.T
            kk = min(k, S.shape[1])
            p = np.argpartition(-S, kk - 1, axis=1)[:, :kk]
            s = np.take_along_axis(S, p, axis=1)
            cs = np.concatenate([best_s[c0:c0 + chunk], s], axis=1)
            ci = np.concatenate([best_i[c0:c0 + chunk], p + r0], axis=1)
            o = np.argpartition(-cs, k - 1, axis=1)[:, :k]
            best_s[c0:c0 + chunk] = np.take_along_axis(cs, o, axis=1)
            best_i[c0:c0 + chunk] = np.take_along_axis(ci, o, axis=1)
        del Eb
    return best_i, best_s


def vote(base, q, idx, sim, after10, power=3.0):
    """Per query: (tids, scores) sorted by decreasing score, seeds removed."""
    out = []
    SEQ = np.asarray(base.seq)                      # 260 MB in RAM: fancy indexing on a memmap is too slow
    for i in range(q.n):
        s = sim[i]
        if s.max() <= 0:
            out.append((np.zeros(0, np.int64), np.zeros(0, np.float32)))
            continue
        w = np.clip((s - s.min()) / max(s.max() - s.min(), 1e-9), 0, 1) ** power
        a = base.indptr[idx[i]]
        e = base.indptr[idx[i] + 1]
        if after10:
            a = np.minimum(a + 10, e)
        ln = e - a
        off = np.concatenate([[0], np.cumsum(ln)])
        posn = np.arange(off[-1]) - np.repeat(off[:-1], ln) + np.repeat(a, ln)
        t = SEQ[posn]
        wv = np.repeat(w, ln).astype(np.float32)
        u, inv = np.unique(t, return_inverse=True)
        sc = np.bincount(inv, weights=wv).astype(np.float32)
        keep = ~np.isin(u, q.seeds(i))
        u, sc = u[keep], sc[keep]
        o = np.argsort(-sc, kind="stable")
        out.append((u[o], sc[o]))
    return out


def main_bench():
    from explore.bench import Bench
    b = Bench()
    base = Base("val")
    cf = np.load(DATA / "meta" / "cf.npy", mmap_mode="r")
    cfn = np.load(DATA / "meta" / "cf_norm.npy")
    nb = len(b.sel) - b.na
    hq = np.repeat(np.arange(len(b.sel)), b.nh)
    hk = hq * KEY + b.htid
    ckey = b.qi * KEY + b.tid
    extra = {}
    for name, file, after10, last in (("full", "val_full.npy", False, 0), ("first", "val_first10.npy", True, 0), ("last3", "val_full.npy", False, 3)):
        E = np.load(OUT / file, mmap_mode="r")
        Q = query_emb(b.q, cf, cfn, last)
        idx, sim = neighbours(Q, E)
        log(f"[{name}] neighbours done; mean top similarity {sim.max(1)[sim.max(1) > 0].mean():.3f}, mean {K}th {sim.min(1)[sim.max(1) > 0].mean():.3f}")
        votes = vote(base, b.q, idx, sim, after10)
        sc = np.full(len(b.tid), np.nan, np.float32)
        rk = np.full(len(b.tid), np.nan, np.float32)
        rel = np.full(len(b.tid), np.nan, np.float32)
        hits_out = n_out = 0
        prec_top = []
        for i, (t, s) in enumerate(votes):
            if len(t) == 0:
                continue
            a, e = b.ptr[i], b.ptr[i + 1]
            o = np.argsort(t)
            p = np.clip(np.searchsorted(t[o], b.tid[a:e]), 0, len(t) - 1)
            ok = t[o][p] == b.tid[a:e]
            sc[a:e] = np.where(ok, s[o][p], 0)
            rk[a:e] = np.where(ok, o[p], 5000)
            rel[a:e] = sc[a:e] / s[0]
            if i >= b.na:
                top = t[:50]
                h = np.isin(i * KEY + top, hk)
                outm = ~np.isin(i * KEY + top, ckey)
                prec_top.append(h.mean()); hits_out += (h & outm).sum(); n_out += outm.sum()
        log(f"[{name}] its own top 50: precision {np.mean(prec_top):.4f}; outside the 500 candidates: {n_out / nb:.1f} per query, hit rate {hits_out / max(n_out, 1):.4f}")
        extra.update({f"sk_{name}": sc, f"sk_{name}_rank": rk, f"sk_{name}_rel": rel, f"sk_{name}_top": np.repeat(sim.max(1), np.diff(b.ptr))})
    np.savez(X / "bench" / "softknn_feats.npz", **extra)
    b.run("softknn_all", extra=extra)
    b.run("softknn_full", extra={k: v for k, v in extra.items() if "full" in k})
    b.run("softknn_first", extra={k: v for k, v in extra.items() if "first" in k})


if __name__ == "__main__":
    if sys.argv[1] == "build":
        build(sys.argv[2] if len(sys.argv) > 2 else "val")
    else:
        main_bench()
