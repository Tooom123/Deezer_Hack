"""Word-level back-off of the title on the v8 rows (block `tk`, appended by dc.feats9 with V9_RAW="px tk").

The exact-title features (title_*, tt_*) only use playlists with EXACTLY the query's title; 30 % of the titled queries
have fewer than 20 of them. Here every word of the title votes (idea and first measurement: the exploration session,
explore/title_tok.py): base playlists whose title contains the word (capped, deterministic), share of them containing
the candidate, as an IDF-weighted probability and as a lift over the candidate's base rate; and the same for the
playlists sharing at least 2 words with the title.
  tk_p_sum, tk_p_max, tk_lift_max, tk_lift_mean, tk_rows_min, tk_n_words, tk_two_p, tk_two_rows   (NaN without title)

  python -m dc.title_tok [sets...]        env: DC_PROCS (5), NN_VER (v8)   -> data/extra/tk/<set>.npy
"""
import multiprocessing as mp
import os
import re
import sys
import unicodedata

import numpy as np

from dc.common import DATA, FEATS, Base, Queries, log, mode_of

NEW = ["tk_p_sum", "tk_p_max", "tk_lift_max", "tk_lift_mean", "tk_rows_min", "tk_n_words", "tk_two_p", "tk_two_rows"]
CAP = 4000
VER = os.environ.get("NN_VER", "v8")
PUNCT = re.compile(r"[^\w\s]|_")
G = {}


def toks(t):
    t = unicodedata.normalize("NFKD", (t or "").lower())
    t = "".join(c for c in t if not unicodedata.combining(c))
    return [w for w in PUNCT.sub(" ", t).split() if len(w) >= 2 or not w.isascii()]


def counts(rows, tids):
    SEQ, indptr = G["seq"], G["indptr"]
    a, e = indptr[rows], indptr[rows + 1]
    ln = e - a
    off = np.concatenate([[0], np.cumsum(ln)])
    pos = np.arange(off[-1]) - np.repeat(off[:-1], ln) + np.repeat(a, ln)
    t = np.sort(SEQ[pos])
    return np.searchsorted(t, tids, "right") - np.searchsorted(t, tids, "left")


def chunk(lo_hi):
    q, ptr, tidall, index, N, freq = G["q"], G["ptr"], G["tid"], G["index"], G["N"], G["freq"]
    lo, hi = lo_hi
    out = np.full((ptr[hi] - ptr[lo], len(NEW)), np.nan, np.float32)
    for i in range(lo, hi):
        title = q.titles[i]
        a, e = ptr[i], ptr[i + 1]
        if not title or a == e:
            continue
        o = out[a - ptr[lo]:e - ptr[lo]]
        ws = [w for w in dict.fromkeys(toks(title)) if w in index]
        tid = tidall[a:e]
        o[:, 5] = len(ws)
        if not ws:
            continue
        P, L, R, allrows = [], [], [], []
        for w in ws:
            rows = index[w]
            n = len(rows)
            if n > CAP:
                rows = rows[:: n // CAP][:CAP]
            p = counts(rows, tid) / len(rows)
            P.append(p * np.log(N / n))
            L.append(p / np.maximum(freq[tid] / N, 1e-9))
            R.append(n)
            allrows.append(index[w])
        P, L = np.asarray(P), np.asarray(L)
        o[:, 0], o[:, 1], o[:, 2], o[:, 3], o[:, 4] = P.sum(0), P.max(0), L.max(0), L.mean(0), min(R)
        if len(ws) >= 2:
            u, cnt = np.unique(np.concatenate(allrows), return_counts=True)
            two = u[cnt >= 2]
            o[:, 7] = len(two)
            if len(two):
                if len(two) > CAP:
                    two = two[:: len(two) // CAP][:CAP]
                o[:, 6] = counts(two, tid) / len(two)
    return out


def build(set_name):
    k = np.load(FEATS / VER / f"{set_name}.keys.npz")
    q = Queries(set_name)
    mode = mode_of(set_name)
    if G.get("mode") != mode:
        base = Base(mode)
        index = {}
        for r, t in enumerate(base.titles):
            for w in set(toks(t)):
                index.setdefault(w, []).append(r)
        G.update(mode=mode, index={w: np.asarray(v, np.int32) for w, v in index.items()}, seq=np.asarray(base.seq),
                 indptr=base.indptr, N=base.n_rows, freq=base.freq.astype(np.float64))
        log(f"[tk] base {mode}: {len(G['index']):,} title words")
    G.update(q=q, ptr=k["ptr"], tid=k["tid"])
    nq = len(k["ptr"]) - 1
    step = 100
    with mp.get_context("fork").Pool(int(os.environ.get("DC_PROCS", 5))) as pool:
        parts = pool.map(chunk, [(i, min(i + step, nq)) for i in range(0, nq, step)], chunksize=2)
    E = np.concatenate(parts)
    d = DATA / "extra" / "tk"
    d.mkdir(parents=True, exist_ok=True)
    np.save(d / f"{set_name}.npy", E)
    msg = f"[tk] {set_name}: {nq:,} queries, {len(E):,} rows, {len(NEW)} columns"
    if "label" in k.files and k["label"].any():
        y = k["label"]
        msg += " · mean on hidden / other rows: " + ", ".join(f"{n} {np.nanmean(E[y == 1, j]):.4g}/{np.nanmean(E[y == 0, j]):.4g}" for j, n in enumerate(NEW))
    log(msg)


if __name__ == "__main__":
    for s in sys.argv[1:]:
        build(s)
