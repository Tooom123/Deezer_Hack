"""O8: word-level back-off of the title. The existing features only use playlists with EXACTLY the same title
(30 % of titled queries have fewer than 20 of them). Here every word of the title votes: base playlists whose title
contains the word (capped, deterministic), share of them containing the candidate, as probability and as lift over
the candidate's base rate, IDF-weighted over the words; plus the same for the playlists sharing >= 2 words.
  python -m explore.title_tok        (bench rows; Modal)
"""
import re
import unicodedata

import numpy as np

from dc.common import Base, log
from explore.bench import Bench
from explore.xc import X

CAP = 4000
PUNCT = re.compile(r"[^\w\s]|_")


def toks(t):
    t = unicodedata.normalize("NFKD", (t or "").lower())
    t = "".join(c for c in t if not unicodedata.combining(c))
    return [w for w in PUNCT.sub(" ", t).split() if len(w) >= 2 or not w.isascii()]


def main():
    b = Bench()
    base = Base("val")
    SEQ = np.asarray(base.seq)
    indptr = base.indptr
    N = base.n_rows
    freq = base.freq.astype(np.float64)
    index = {}
    for r, t in enumerate(base.titles):
        for w in set(toks(t)):
            index.setdefault(w, []).append(r)
    index = {w: np.asarray(v, np.int32) for w, v in index.items()}
    log(f"token index: {len(index):,} words")
    names = ("tk_p_sum", "tk_p_max", "tk_lift_max", "tk_lift_mean", "tk_rows_min", "tk_n_words", "tk_two_p", "tk_two_rows")
    extra = {k: np.full(len(b.tid), np.nan, np.float32) for k in names}

    def counts(rows, tids):
        a, e = indptr[rows], indptr[rows + 1]
        ln = e - a
        off = np.concatenate([[0], np.cumsum(ln)])
        pos = np.arange(off[-1]) - np.repeat(off[:-1], ln) + np.repeat(a, ln)
        t = np.sort(SEQ[pos])
        return np.searchsorted(t, tids, "right") - np.searchsorted(t, tids, "left")

    for i in range(len(b.sel)):
        title = b.q.titles[i]
        if not title:
            continue
        ws = [w for w in dict.fromkeys(toks(title)) if w in index]
        a, e = b.ptr[i], b.ptr[i + 1]
        tid = b.tid[a:e]
        extra["tk_n_words"][a:e] = len(ws)
        if not ws:
            continue
        P, L, R = [], [], []
        allrows = []
        for w in ws:
            rows = index[w]
            n = len(rows)
            if n > CAP:
                rows = rows[:: n // CAP][:CAP]
            c = counts(rows, tid)
            p = c / len(rows)
            idf = np.log(N / n)
            P.append(p * idf); L.append(p / np.maximum(freq[tid] / N, 1e-9)); R.append(n)
            allrows.append(index[w])
        P, L = np.asarray(P), np.asarray(L)
        extra["tk_p_sum"][a:e] = P.sum(0); extra["tk_p_max"][a:e] = P.max(0)
        extra["tk_lift_max"][a:e] = L.max(0); extra["tk_lift_mean"][a:e] = L.mean(0)
        extra["tk_rows_min"][a:e] = min(R)
        if len(ws) >= 2:
            u, cnt = np.unique(np.concatenate(allrows), return_counts=True)
            two = u[cnt >= 2]
            extra["tk_two_rows"][a:e] = len(two)
            if len(two):
                if len(two) > CAP:
                    two = two[:: len(two) // CAP][:CAP]
                extra["tk_two_p"][a:e] = counts(two, tid) / len(two)
        if i % 5000 == 0:
            log(f"   {i}/{len(b.sel)}")
    np.savez(X / "bench" / "title_tok_feats.npz", **extra)
    b.run("title_tok", extra=extra)


if __name__ == "__main__":
    main()
