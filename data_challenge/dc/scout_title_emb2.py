"""« Titre seul » generator, variant 2: aims at the RECALL CEILING of the 500 candidates (for a downstream re-ranker),
not at the top 50 alone. Same embedding neighbourhood of titles as dc.scout_title_emb, plus:

  - a longer cut per title (STE2_CAP, default 10000 tracks) and larger K;
  - an ARTIST vote spread to the artist's tracks, to reach tracks of the scene never seen under these titles:
      art(a)   = sum_u w(u) * (track occurrences of artist a in playlists titled u) / n(u)
      sart(t)  = art(artist(t)) * freq(t) / sum of freq over the artist's STE2_ART_TRACKS most frequent tracks
  - final score = title_vote / max + BETA * sart / max (per query), top 500.
K, TAU, DELTA, BETA are chosen on rr_train « titre seul » queries for the real ceiling @500
(mean over queries of min(50, hidden tracks in the 500) / hidden), the measure a re-ranker can use; top-50 score shown too.

  python -m dc.scout_title_emb2 [sets...]
  env: STE2_NAME (ste2), STE2_CAP (10000), STE2_ART_TRACKS (50), STE_MODEL, STE_TUNE (2000), STE_TOP (500)
  -> data/nn_title/<STE2_NAME>/<set>.npz : qid [n], tid [n, 500] int32 (-1 = padding), score [n, 500] float32 (0 = padding)
"""
import os
import sys

os.environ.setdefault("STE_CAP", os.environ.get("STE2_CAP", "10000"))

import numpy as np  # noqa: E402
import scipy.sparse as sp  # noqa: E402

import dc.scout_title_emb as ste  # noqa: E402
from dc.common import DATA, Base, Queries, hm, load_hidden, log, mode_of, per_query  # noqa: E402

NAME = os.environ.get("STE2_NAME", "ste2")
ART_TRACKS = int(os.environ.get("STE2_ART_TRACKS", 50))
TOP = ste.TOP
GRID = [(k, tau, d, beta) for k in (30, 100) for tau in (0.03, 0.1) for d in (0.5,) for beta in (0.0, 0.1, 0.3, 1.0)]


class Index2(ste.TitleIndex):
    def __init__(self, mode):
        super().__init__(mode)
        base = Base(mode)
        art = np.load(DATA / "meta" / "artist.npy")[: base.n_items].astype(np.int64)
        self.art = art
        na = int(art.max()) + 1
        # title x artist mass from the (cut) title x track shares
        T = self.T.tocoo()
        ka = art[T.col] >= 0                             # -1 = unknown artist (66 580 tracks): left out of the artist vote
        self.TA = sp.csr_matrix((T.data[ka], (T.row[ka], art[T.col][ka])), shape=(T.shape[0], na))
        self.TA.sum_duplicates()
        # artist -> its ART_TRACKS most frequent tracks, with weights freq / sum
        f = base.freq.astype(np.float64)
        o = np.lexsort((-f, art))                       # by artist, then frequency desc
        a_sorted = art[o]
        first = np.r_[0, np.flatnonzero(np.diff(a_sorted)) + 1]
        rank = np.arange(len(o)) - np.repeat(first, np.diff(np.r_[first, len(o)]))
        keep = (rank < ART_TRACKS) & (f[o] > 0) & (a_sorted >= 0)
        t, a = o[keep], a_sorted[keep]
        w = f[t]
        tot = np.bincount(a, weights=w, minlength=na)
        self.AT = sp.csr_matrix((w / tot[a], (a, t)), shape=(na, base.n_items))
        log(f"[{NAME}] base {mode}: title x artist {self.TA.nnz:,} cells, artist -> tracks {self.AT.nnz:,} cells")

    def score2(self, sims, nbr, k, tau, delta, beta):
        k = min(k, sims.shape[1])
        s, j = sims[:, :k], nbr[:, :k]
        w = np.exp((s - s[:, :1]) / tau) * self.n[j] ** delta
        w /= w.sum(1, keepdims=True)
        tids = np.full((len(s), TOP), -1, np.int32)
        scores = np.zeros((len(s), TOP), np.float32)
        bs = int(max(8, min(256, 2e8 // (k * ste.CAP))))
        for lo in range(0, len(s), bs):
            hi = min(lo + bs, len(s))
            W = sp.csr_matrix((w[lo:hi].ravel(), j[lo:hi].ravel(), np.arange(0, (hi - lo) * k + 1, k)), shape=(hi - lo, len(self.names)))
            R = (W @ self.T).tocsr()
            if beta > 0:
                A = (W @ self.TA).tocsr()
                # keep the 300 strongest artists per query before spreading
                rows, cols, vals = [], [], []
                for i in range(hi - lo):
                    a0, a1 = A.indptr[i], A.indptr[i + 1]
                    d, c = A.data[a0:a1], A.indices[a0:a1]
                    if len(d) > 300:
                        jj = np.argpartition(-d, 300)[:300]
                        d, c = d[jj], c[jj]
                    rows.append(np.full(len(d), i))
                    cols.append(c)
                    vals.append(d)
                A = sp.csr_matrix((np.concatenate(vals), (np.concatenate(rows), np.concatenate(cols))), shape=A.shape)
                S = (A @ self.AT).tocsr()
                rmax = np.maximum(R.max(axis=1).toarray().ravel(), 1e-12)
                smax = np.maximum(S.max(axis=1).toarray().ravel(), 1e-12)
                R = (sp.diags(1 / rmax) @ R + beta * (sp.diags(1 / smax) @ S)).tocsr()
            for i in range(hi - lo):
                a0, a1 = R.indptr[i], R.indptr[i + 1]
                d, c = R.data[a0:a1], R.indices[a0:a1]
                if len(d) > TOP:
                    jj = np.argpartition(-d, TOP)[:TOP]
                    d, c = d[jj], c[jj]
                o = np.lexsort((c, -d))
                tids[lo + i, :len(o)] = c[o]
                scores[lo + i, :len(o)] = d[o]
        return tids, scores


def ceiling(q, idx, tids):
    hp, ht = load_hidden(q)
    out = []
    for n, i in enumerate(idx):
        h = ht[hp[i]:hp[i + 1]]
        if len(h) == 0:
            continue
        hits = np.isin(tids[n][tids[n] >= 0], h).sum()
        out.append(min(50, hits) / len(h))
    return float(np.mean(out))


def main(sets):
    best = None
    for mode in ("val", "full"):
        todo = [s for s in sets if mode_of(s) == mode]
        if not todo:
            continue
        ix = Index2(mode)
        if best is None:
            q = Queries("rr_train")
            idx = np.flatnonzero(q.scen == 0)[:ste.NTUNE]
            sims, nbr = ix.neighbours([q.titles[i] for i in idx])
            ref = ix.score2(sims, nbr, 30, 0.03, 0.5, 0.0)[0]
            log(f"[{NAME}] rr_train reference (variant 1 setting K=30 tau=0.03 delta=0.5, cut {ste.CAP}): "
                f"ceiling@500 {ceiling(q, idx, ref):.4f} · top 50 {ste.evaluate(q, idx, ref)[0]:.4f}")
            res = []
            for g in GRID:
                t = ix.score2(sims, nbr, *g)[0]
                c, sc = ceiling(q, idx, t), ste.evaluate(q, idx, t)[0]
                res.append((c, g))
                log(f"[{NAME}] tune rr_train K={g[0]} tau={g[1]} delta={g[2]} beta={g[3]}: ceiling@500 {c:.4f} · top 50 {sc:.4f}")
            best = max(res)[1]
            log(f"[{NAME}] chosen {best} for the ceiling @500 ({max(res)[0]:.4f})")
        for s in todo:
            q = Queries(s)
            idx = np.flatnonzero(q.scen == 0)
            sims, nbr = ix.neighbours([q.titles[i] for i in idx])
            tids, scores = ix.score2(sims, nbr, *best)
            d = DATA / "nn_title" / NAME
            d.mkdir(parents=True, exist_ok=True)
            np.savez(d / f"{s}.npz", qid=q.qid[idx], tid=tids, score=scores)
            msg = f"[{NAME}] {s}: {len(idx)} « titre seul » queries written"
            if s in ("dev", "dev_uniform"):
                v1 = ix.score2(sims, nbr, 30, 0.03, 0.5, 0.0)[0]
                msg += (f" · ceiling@500 {ceiling(q, idx, tids):.4f} (variant-1 setting {ceiling(q, idx, v1):.4f}) · "
                        f"top 50 {ste.evaluate(q, idx, tids)[0]:.4f} (variant-1 setting {ste.evaluate(q, idx, v1)[0]:.4f})")
            log(msg)
    log(f"[{NAME}] STE2 DONE")


if __name__ == "__main__":
    main(sys.argv[1:] or ["rr_train", "dev", "dev_uniform", "holdout", "test"])
