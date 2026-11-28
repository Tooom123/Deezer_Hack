"""Extra pair features on the v8 rows (block `px`, appended by dc.feats9 with V9_RAW=px).

Conditional probabilities P(candidate | visible track) = base playlists with both / playlists scanned for the visible
track (postings capped at CAP, as in dc.feats8, whose ii_* use a cosine-like normalisation instead):
  pc_max, pc_mean, pc_n2        max and mean over the visible tracks; visible tracks co-occurring at least twice
  pc_max3, pc_mean3, pc_n2_3    the same over the last 3 visible tracks
Title, conditioned on the visible tracks: among the base playlists with exactly the query's title that share at least
one visible track with it,
  tt_cnt, tt_share, tt_n        how many contain the candidate, that count / their number, their number
(NaN when the query has no title or no visible track.)

  python -m dc.pairx [sets...]        env: DC_PROCS (5)      -> data/extra/px/<set>.npy  [rows of v8, 9] float32
"""
import multiprocessing as mp
import os
import sys

import numba as nb
import numpy as np

from dc.common import DATA, FEATS, Base, Queries, log, mode_of

NEW = ["pc_max", "pc_mean", "pc_n2", "pc_max3", "pc_mean3", "pc_n2_3", "tt_cnt", "tt_share", "tt_n"]
CAP = 3000
G = {}


@nb.njit(cache=True)
def pairx(seeds, cand, seq, indptr, iptr, irow, cap, slot, trows, sslot, out):
    n, m = len(seeds), len(cand)
    for j in range(m):
        slot[cand[j]] = j
    co = np.zeros(m, np.float64)
    for k in range(n):
        s = seeds[k]
        a, b = iptr[s], iptr[s + 1]
        step = max(1, (b - a) // cap)
        co[:] = 0.0
        ns = 0
        p = a
        while p < b:
            r = irow[p]
            for z in range(indptr[r], indptr[r + 1]):
                j = slot[seq[z]]
                if j >= 0:
                    co[j] += 1.0
            ns += 1
            p += step
        if ns == 0:
            continue
        last3 = k >= n - 3
        for j in range(m):
            if co[j] > 0:
                v = co[j] / ns
                out[j, 1] += v
                if v > out[j, 0]:
                    out[j, 0] = v
                if co[j] >= 2:
                    out[j, 2] += 1.0
                if last3:
                    out[j, 4] += v
                    if v > out[j, 3]:
                        out[j, 3] = v
                    if co[j] >= 2:
                        out[j, 5] += 1.0
    nt = 0
    if len(trows) > 0:
        for k in range(n):
            sslot[seeds[k]] = 1
        for i in range(len(trows)):
            r = trows[i]
            share = False
            for z in range(indptr[r], indptr[r + 1]):
                if sslot[seq[z]] == 1:
                    share = True
                    break
            if share:
                nt += 1
                for z in range(indptr[r], indptr[r + 1]):
                    j = slot[seq[z]]
                    if j >= 0:
                        out[j, 6] += 1.0
        for k in range(n):
            sslot[seeds[k]] = 0
    for j in range(m):
        out[j, 1] /= n
        out[j, 4] /= min(n, 3)
        out[j, 8] = nt
        out[j, 7] = out[j, 6] / nt if nt > 0 else np.nan
        slot[cand[j]] = -1


def chunk(lo_hi):
    q, ptr, tid, base = G["q"], G["ptr"], G["tid"], G["base"]
    if "slot" not in G:
        G["slot"] = np.full(base.n_items, -1, np.int32)
        G["sslot"] = np.zeros(base.n_items, np.int8)
        G["seq"] = np.asarray(base.seq)
        G["irow"] = np.asarray(G["inv"][1])
    lo, hi = lo_hi
    none = np.zeros(0, np.int32)
    out = np.zeros((ptr[hi] - ptr[lo], len(NEW)), np.float32)
    for i in range(lo, hi):
        s = q.seeds(i)
        a, b = ptr[i], ptr[i + 1]
        if len(s) == 0 or a == b:
            out[a - ptr[lo]:b - ptr[lo]] = np.nan
            continue
        t = q.titles[i]
        tr = G["trows"].get(t, none) if t else none
        o = np.zeros((b - a, len(NEW)), np.float64)
        pairx(np.ascontiguousarray(s, np.int32), np.ascontiguousarray(tid[a:b], np.int32), G["seq"], base.indptr, G["inv"][0],
              G["irow"], CAP, G["slot"], tr, G["sslot"], o)
        if not t:
            o[:, 6:9] = np.nan
        out[a - ptr[lo]:b - ptr[lo]] = o
    return out


def build(set_name):
    k = np.load(FEATS / "v8" / f"{set_name}.keys.npz")
    q = Queries(set_name)
    base = Base(mode_of(set_name))
    for key in ("slot", "sslot", "seq", "irow"):
        G.pop(key, None)
    G.update(q=q, ptr=k["ptr"], tid=k["tid"], base=base, inv=base.inv(), trows=base.title_rows())
    nq = len(k["ptr"]) - 1
    step = 200
    with mp.get_context("fork").Pool(int(os.environ.get("DC_PROCS", 5))) as pool:
        parts = pool.map(chunk, [(i, min(i + step, nq)) for i in range(0, nq, step)], chunksize=1)
    E = np.concatenate(parts)
    d = DATA / "extra" / "px"
    d.mkdir(parents=True, exist_ok=True)
    np.save(d / f"{set_name}.npy", E)
    y = k["label"] if "label" in k.files else None
    msg = f"[px] {set_name}: {nq:,} queries, {len(E):,} rows, {len(NEW)} columns"
    if y is not None and y.any():
        msg += " · mean on hidden / other rows: " + ", ".join(
            f"{n} {np.nanmean(E[y == 1, j]):.4g}/{np.nanmean(E[y == 0, j]):.4g}" for j, n in enumerate(NEW))
    log(msg)


if __name__ == "__main__":
    for s in sys.argv[1:]:
        build(s)
