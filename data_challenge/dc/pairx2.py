"""Second block of pair features on the v8 rows (block `px2`, appended by dc.feats9 with V9_RAW="px px2").

Same scan as dc.pairx (postings of every visible track, capped at CAP), other ways of counting a co-occurrence:
  pa_max, pa_mean, pa_last, pa_mean3   P(candidate comes AFTER the visible track | visible track): max, mean, for the
                                       last visible track, mean over the last 3 (the task is a continuation)
  pl_max, pl_mean                      co-occurrence weighted by 1 / playlist length (a short playlist is sharper evidence)
  pv_max, pv_mean                      co-occurrence weighted by log(1 + favourites) of the playlist
Title conditioned on the visible tracks, refined (see tt_* in dc.pairx):
  tt_w        same count, each same-title playlist weighted by how many visible tracks it shares, normalised
  tt_after    share of those playlists where the candidate comes after their last shared visible track
  ts_share, ts_n   like tt_share / tt_n with a looser title key: lower case, punctuation removed, tokens sorted
(NaN when the query has no title or no visible track.)

  python -m dc.pairx2 [sets...]        env: DC_PROCS (5)      -> data/extra/px2/<set>.npy  [rows of v8, 12] float32
"""
import multiprocessing as mp
import os
import re
import sys

import numba as nb
import numpy as np

from dc.common import DATA, FEATS, Base, Queries, log, mode_of

NEW = ["pa_max", "pa_mean", "pa_last", "pa_mean3", "pl_max", "pl_mean", "pv_max", "pv_mean", "tt_w", "tt_after", "ts_share", "ts_n"]
CAP = 3000
G = {}
_PUNCT = re.compile(r"[^\w\s]+", re.UNICODE)


def loose_key(t):
    """Looser title key: lower case, punctuation dropped, tokens sorted ("80s Rock!" == "rock 80s")."""
    toks = sorted(set(_PUNCT.sub(" ", t.lower()).split()))
    return " ".join(toks)


@nb.njit(cache=True)
def pairx2(seeds, cand, seq, indptr, iptr, irow, ipos, lw, fw, cap, slot, trows, srows, sslot, out):
    n, m = len(seeds), len(cand)
    for j in range(m):
        slot[cand[j]] = j
    ca = np.zeros(m, np.float64)
    cl = np.zeros(m, np.float64)
    cv = np.zeros(m, np.float64)
    for k in range(n):
        s = seeds[k]
        a, b = iptr[s], iptr[s + 1]
        step = max(1, (b - a) // cap)
        ca[:] = 0.0
        cl[:] = 0.0
        cv[:] = 0.0
        ns = 0
        nl = 0.0
        nv = 0.0
        p = a
        while p < b:
            r, ps = irow[p], ipos[p]
            x = indptr[r]
            w1, w2 = lw[r], fw[r]
            for z in range(x, indptr[r + 1]):
                j = slot[seq[z]]
                if j >= 0:
                    if z - x > ps:
                        ca[j] += 1.0
                    cl[j] += w1
                    cv[j] += w2
            ns += 1
            nl += w1
            nv += w2
            p += step
        if ns == 0:
            continue
        for j in range(m):
            if cl[j] > 0:
                v = ca[j] / ns
                out[j, 1] += v
                if v > out[j, 0]:
                    out[j, 0] = v
                if k == n - 1:
                    out[j, 2] = v
                if k >= n - 3:
                    out[j, 3] += v
                v = cl[j] / nl
                out[j, 5] += v
                if v > out[j, 4]:
                    out[j, 4] = v
                if nv > 0:
                    v = cv[j] / nv
                    out[j, 7] += v
                    if v > out[j, 6]:
                        out[j, 6] = v
    for k in range(n):
        sslot[seeds[k]] = 1
    nt = 0
    wt = 0.0
    for i in range(len(trows)):
        r = trows[i]
        x = indptr[r]
        shared = 0
        last = -1
        for z in range(x, indptr[r + 1]):
            if sslot[seq[z]] == 1:
                shared += 1
                last = z
        if shared > 0:
            nt += 1
            wt += shared
            for z in range(x, indptr[r + 1]):
                j = slot[seq[z]]
                if j >= 0:
                    out[j, 8] += shared
                    if z > last:
                        out[j, 9] += 1.0
    nts = 0
    for i in range(len(srows)):
        r = srows[i]
        share = False
        for z in range(indptr[r], indptr[r + 1]):
            if sslot[seq[z]] == 1:
                share = True
                break
        if share:
            nts += 1
            for z in range(indptr[r], indptr[r + 1]):
                j = slot[seq[z]]
                if j >= 0:
                    out[j, 10] += 1.0
    for k in range(n):
        sslot[seeds[k]] = 0
    for j in range(m):
        out[j, 1] /= n
        out[j, 3] /= min(n, 3)
        out[j, 5] /= n
        out[j, 7] /= n
        out[j, 8] = out[j, 8] / wt if wt > 0 else np.nan
        out[j, 9] = out[j, 9] / nt if nt > 0 else np.nan
        out[j, 10] = out[j, 10] / nts if nts > 0 else np.nan
        out[j, 11] = nts
        slot[cand[j]] = -1


def chunk(lo_hi):
    q, ptr, tid, base = G["q"], G["ptr"], G["tid"], G["base"]
    if "slot" not in G:
        G["slot"] = np.full(base.n_items, -1, np.int32)
        G["sslot"] = np.zeros(base.n_items, np.int8)
        G["seq"] = np.asarray(base.seq)
        G["irow"], G["ipos"] = np.asarray(G["inv"][1]), np.asarray(G["inv"][2])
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
        sr = G["srows"].get(loose_key(t), none) if t else none
        o = np.zeros((b - a, len(NEW)), np.float64)
        pairx2(np.ascontiguousarray(s, np.int32), np.ascontiguousarray(tid[a:b], np.int32), G["seq"], base.indptr, G["inv"][0],
               G["irow"], G["ipos"], G["lw"], G["fw"], CAP, G["slot"], tr, sr, G["sslot"], o)
        if not t:
            o[:, 8:12] = np.nan
        out[a - ptr[lo]:b - ptr[lo]] = o
    return out


def build(set_name):
    k = np.load(FEATS / "v8" / f"{set_name}.keys.npz")
    q = Queries(set_name)
    base = Base(mode_of(set_name))
    for key in ("slot", "sslot", "seq", "irow", "ipos"):
        G.pop(key, None)
    d = {}
    for r, t in enumerate(base.titles):
        if t:
            d.setdefault(loose_key(t), []).append(r)
    srows = {t: np.asarray(r, np.int32) for t, r in d.items() if t}
    G.update(q=q, ptr=k["ptr"], tid=k["tid"], base=base, inv=base.inv(), trows=base.title_rows(), srows=srows,
             lw=(1.0 / np.maximum(base.lens, 1)).astype(np.float64), fw=np.log1p(np.maximum(base.favs, 0)).astype(np.float64))
    nq = len(k["ptr"]) - 1
    step = 200
    with mp.get_context("fork").Pool(int(os.environ.get("DC_PROCS", 5))) as pool:
        parts = pool.map(chunk, [(i, min(i + step, nq)) for i in range(0, nq, step)], chunksize=1)
    E = np.concatenate(parts)
    out = DATA / "extra" / "px2"
    out.mkdir(parents=True, exist_ok=True)
    np.save(out / f"{set_name}.npy", E)
    y = k["label"] if "label" in k.files else None
    msg = f"[px2] {set_name}: {nq:,} queries, {len(E):,} rows, {len(NEW)} columns ({len(srows):,} loose title keys for {len(G['trows']):,} exact titles)"
    if y is not None and y.any():
        msg += " · mean on hidden / other rows: " + ", ".join(
            f"{n} {np.nanmean(E[y == 1, j]):.4g}/{np.nanmean(E[y == 0, j]):.4g}" for j, n in enumerate(NEW))
    log(msg)


if __name__ == "__main__":
    for s in sys.argv[1:]:
        build(s)
