# Ported as is from the exploration session (explore/gen_title_backoff.py); only the import of `toks` changes.
"""Generator x_title_backoff for the « titre seul » queries (scenario 0) of every set — never evaluated here on dev,
holdout or lock. Same rule as explore.title_only_backoff, variant "2-word match then words", m = 5:

  score(t) = n0 / (n0 + 5) * P0(t) + 5 / (n0 + 5) * Pback(t)
  P0 = share of the n0 base playlists with exactly the title that contain t (the current reference ranks by it);
  Pback = 0.7 * P2 + 0.3 * Pw when at least 3 other base playlists share >= 2 words of the title, else Pw;
  Pw = idf-weighted mean over the words of the title of the share of the playlists whose title contains the word.
Base `val` for the validation sets, `full` for the test. Output: data/cands/x_title_backoff/<set>.parquet (qid, tid,
score; <= 1000 rows per query, sorted by qid then score desc, ties by smaller tid).
  python -m dc.gen_title_backoff [sets...]
"""
import sys

import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq

from dc.common import CANDS, Base, Queries, log, mode_of
from dc.title_tok import toks

CAP = 3000
M = 5
OUT = CANDS / "x_title_backoff"


def run(sets):
    OUT.mkdir(parents=True, exist_ok=True)
    for mode in ("val", "full"):
        todo = [s for s in sets if mode_of(s) == mode]
        if not todo:
            continue
        base = Base(mode)
        SEQ = np.asarray(base.seq)
        indptr = base.indptr
        N = base.n_rows
        tr = base.title_rows()
        index = {}
        for r, t in enumerate(base.titles):
            for w in set(toks(t)):
                index.setdefault(w, []).append(r)
        index = {w: np.asarray(v, np.int32) for w, v in index.items()}

        def share(rows):
            if len(rows) > CAP:
                rows = rows[:: len(rows) // CAP][:CAP]
            a, e = indptr[rows], indptr[rows + 1]
            ln = e - a
            off = np.concatenate([[0], np.cumsum(ln)])
            pos = np.arange(off[-1]) - np.repeat(off[:-1], ln) + np.repeat(a, ln)
            t, c = np.unique(SEQ[pos], return_counts=True)
            return t, c / len(rows)

        for s in todo:
            q = Queries(s)
            Q, T, S = [], [], []
            for i in np.where(q.scen == 0)[0]:
                title = q.titles[i]
                rows0 = tr.get(title, np.zeros(0, np.int32))
                n0 = len(rows0)
                ws = [w for w in dict.fromkeys(toks(title)) if w in index]
                t0, p0 = share(rows0) if n0 else (np.zeros(0, np.int32), np.zeros(0))
                tw, pw = np.zeros(0, np.int32), np.zeros(0)
                if ws:
                    idf = np.asarray([np.log(N / len(index[w])) for w in ws])
                    ts, ps = [], []
                    for w, d in zip(ws, idf):
                        t, p = share(index[w])
                        ts.append(t); ps.append(p * d / idf.sum())
                    tw, inv = np.unique(np.concatenate(ts), return_inverse=True)
                    pw = np.bincount(inv, weights=np.concatenate(ps))
                t2, p2 = np.zeros(0, np.int32), np.zeros(0)
                if len(ws) >= 2:
                    u, c = np.unique(np.concatenate([index[w] for w in ws]), return_counts=True)
                    two = u[c >= 2]
                    two = two[~np.isin(two, rows0)]
                    if len(two) >= 3:
                        t2, p2 = share(two)
                allt = np.unique(np.concatenate([t0, tw, t2]))
                if len(allt) == 0:
                    continue

                def at(t, p):
                    o = np.zeros(len(allt))
                    o[np.searchsorted(allt, t)] = p
                    return o
                back = 0.7 * at(t2, p2) + 0.3 * at(tw, pw) if len(t2) else at(tw, pw)
                lam = n0 / (n0 + M)
                sc = lam * at(t0, p0) + (1 - lam) * back
                keep = sc > 0
                o = np.lexsort((allt[keep], -sc[keep]))[:1000]
                Q.append(np.full(len(o), q.qid[i], np.int64)); T.append(allt[keep][o].astype(np.int32)); S.append(sc[keep][o].astype(np.float32))
            qid, tid, score = np.concatenate(Q), np.concatenate(T), np.concatenate(S)
            o = np.argsort(qid, kind="stable")
            pq.write_table(pa.table({"qid": qid[o], "tid": tid[o], "score": score[o]}), OUT / f"{s}.parquet", compression="zstd")
            log(f"[x_title_backoff] {s}: {len(Q):,} title-only queries of {(q.scen == 0).sum():,}, {len(qid):,} rows")
        del base, SEQ, index


if __name__ == "__main__":
    run(sys.argv[1:] or ["rr_train", "dev", "dev_uniform", "holdout", "lock", "test"])
