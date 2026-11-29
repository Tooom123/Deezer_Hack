"""« Titre seul » generator: playlist title -> multilingual sentence embedding -> nearest base titles -> vote of their tracks.

Why: the current back-off matches title WORDS; an embedding also links variants, translations and synonyms
("rap fr" ~ "rap français" ~ "french rap", "sertanejo" ~ "sertanejo universitário", "chill" ~ "relax" ~ "détente"),
and handles the ~4 % of test titles absent from the base.

  score(t) = sum over the K nearest distinct base titles u of  w(u) * share(t | u)
  w(u)     = exp((sim(u) - sim_max) / TAU) * n(u)^DELTA        (sim = cosine of e5 embeddings; the exact title has sim 1)
  share(t | u) = playlists titled u that contain t / n(u), each title's distribution cut to its CAP best tracks
K, TAU, DELTA are chosen on the « titre seul » queries of rr_train (never on dev); dev is only reported.
Statistics: base `val` for the validation sets, `full` for the test (same rule as dc.gen_title_backoff).

  python -m dc.scout_title_emb [sets...]      (default: rr_train dev dev_uniform holdout test)
  env: STE_MODEL (intfloat/multilingual-e5-base, 278 M parameters, ~1.1 GB download), STE_NAME (ste), STE_CAP (3000),
       STE_TUNE (2000 rr_train queries), STE_TOP (500)
  -> data/nn_title/<STE_NAME>/<set>.npz : qid [n], tid [n, 500] int32 (-1 = padding), score [n, 500] float32 (0 = padding),
     for the scenario-0 queries of the set, best first. Needs `transformers` (uv pip install transformers).
"""
import os
import sys

import numpy as np
import scipy.sparse as sp
import torch

from dc.common import DATA, Base, Queries, hm, load_hidden, log, mode_of, per_query

MODEL = os.environ.get("STE_MODEL", "intfloat/multilingual-e5-base")
NAME = os.environ.get("STE_NAME", "ste")
CAP = int(os.environ.get("STE_CAP", 3000))
NTUNE = int(os.environ.get("STE_TUNE", 2000))
TOP = int(os.environ.get("STE_TOP", 500))
KMAX = 200
GRID = [(k, tau, d) for k in (10, 30, 100, 200) for tau in (0.01, 0.03, 0.1) for d in (0.0, 0.5)]
dev = torch.device("cuda" if torch.cuda.is_available() else "cpu")
_enc = None


def embed(texts):
    global _enc
    from transformers import AutoModel, AutoTokenizer
    if _enc is None:
        _enc = (AutoTokenizer.from_pretrained(MODEL), AutoModel.from_pretrained(MODEL).to(dev).eval().half())
    tok, mod = _enc
    out = []
    with torch.no_grad():
        for i in range(0, len(texts), 1024):
            b = tok(["query: " + t for t in texts[i:i + 1024]], padding=True, truncation=True, max_length=32, return_tensors="pt").to(dev)
            h = mod(**b).last_hidden_state
            m = b["attention_mask"].unsqueeze(-1).to(h.dtype)
            e = (h * m).sum(1) / m.sum(1)
            out.append(torch.nn.functional.normalize(e.float(), dim=1))
    return torch.cat(out)


class TitleIndex:
    def __init__(self, mode):
        base = Base(mode)
        tl = base.titles
        ids, names = {}, []
        row_t = np.full(base.n_rows, -1, np.int64)
        for r, t in enumerate(tl):
            if t:
                if t not in ids:
                    ids[t] = len(names)
                    names.append(t)
                row_t[r] = ids[t]
        self.names = names
        self.n = np.bincount(row_t[row_t >= 0], minlength=len(names)).astype(np.float64)
        rr = np.repeat(row_t, base.lens)
        seq = np.asarray(base.seq)
        k = rr >= 0
        T = sp.csr_matrix((np.ones(k.sum(), np.float32), (rr[k], seq[k])), shape=(len(names), base.n_items))
        T.sum_duplicates()
        # keep each title's CAP most frequent tracks, as shares
        data, ind, ptr = [], [], [0]
        for i in range(T.shape[0]):
            a, b = T.indptr[i], T.indptr[i + 1]
            d, c = T.data[a:b], T.indices[a:b]
            if len(d) > CAP:
                j = np.argpartition(-d, CAP)[:CAP]
                d, c = d[j], c[j]
            data.append(d / self.n[i])
            ind.append(c)
            ptr.append(ptr[-1] + len(d))
        self.T = sp.csr_matrix((np.concatenate(data), np.concatenate(ind), np.array(ptr)), shape=T.shape)
        self.E = embed(names)
        log(f"[{NAME}] base {mode}: {len(names):,} distinct titles, {self.T.nnz:,} (title, track) shares kept")

    def neighbours(self, titles):
        Q = embed([t or "" for t in titles])
        s, j = torch.topk(Q @ self.E.T, min(KMAX, self.E.shape[0]), dim=1)
        return s.cpu().numpy(), j.cpu().numpy()

    def score(self, sims, nbr, k, tau, delta):
        k = min(k, sims.shape[1])
        s, j = sims[:, :k], nbr[:, :k]
        w = np.exp((s - s[:, :1]) / tau) * self.n[j] ** delta
        w /= w.sum(1, keepdims=True)
        tids = np.full((len(s), TOP), -1, np.int32)
        scores = np.zeros((len(s), TOP), np.float32)
        for lo in range(0, len(s), 256):
            hi = min(lo + 256, len(s))
            W = sp.csr_matrix((w[lo:hi].ravel(), j[lo:hi].ravel(), np.arange(0, (hi - lo) * k + 1, k)), shape=(hi - lo, len(self.names)))
            R = (W @ self.T).tocsr()
            for i in range(hi - lo):
                a, b = R.indptr[i], R.indptr[i + 1]
                d, c = R.data[a:b], R.indices[a:b]
                if len(d) > TOP:
                    j2 = np.argpartition(-d, TOP)[:TOP]
                    d, c = d[j2], c[j2]
                o = np.lexsort((c, -d))
                tids[lo + i, :len(o)] = c[o]
                scores[lo + i, :len(o)] = d[o]
        return tids, scores


def evaluate(q, idx, tids):
    hp, ht = load_hidden(q)
    lens = (tids >= 0).sum(1)
    ptr = np.concatenate([[0], np.cumsum(lens)])
    flat = np.concatenate([tids[i, :lens[i]] for i in range(len(idx))])
    hl = hp[idx + 1] - hp[idx]
    hptr = np.concatenate([[0], np.cumsum(hl)])
    hflat = np.concatenate([ht[hp[i]:hp[i + 1]] for i in idx])
    nd, rc = per_query(ptr, flat, hptr, hflat)
    return hm(nd.mean(), rc.mean()), nd.mean(), rc.mean()


def main(sets):
    best = None
    for mode in ("val", "full"):
        todo = [s for s in sets if mode_of(s) == mode]
        if not todo:
            continue
        ix = TitleIndex(mode)
        if best is None:
            q = Queries("rr_train")
            idx = np.flatnonzero(q.scen == 0)[:NTUNE]
            sims, nbr = ix.neighbours([q.titles[i] for i in idx])
            res = []
            for k, tau, d in GRID:
                sc = evaluate(q, idx, ix.score(sims, nbr, k, tau, d)[0])
                res.append((sc[0], (k, tau, d)))
                log(f"[{NAME}] tune rr_train ({len(idx)} « titre seul ») K={k} tau={tau} delta={d}: score {sc[0]:.4f} ndcg {sc[1]:.4f} recall {sc[2]:.4f}")
            exact = evaluate(q, idx, ix.score(sims, nbr, 1, 1.0, 0.0)[0])
            best = max(res)[1]
            log(f"[{NAME}] chosen K, tau, delta = {best} ({max(res)[0]:.4f}) · nearest title alone (≈ exact-title count): {exact[0]:.4f}")
        for s in todo:
            q = Queries(s)
            idx = np.flatnonzero(q.scen == 0)
            sims, nbr = ix.neighbours([q.titles[i] for i in idx])
            tids, scores = ix.score(sims, nbr, *best)
            d = DATA / "nn_title" / NAME
            d.mkdir(parents=True, exist_ok=True)
            np.savez(d / f"{s}.npz", qid=q.qid[idx], tid=tids, score=scores)
            msg = f"[{NAME}] {s}: {len(idx)} « titre seul » queries written"
            if s in ("dev", "dev_uniform"):
                sc = evaluate(q, idx, tids)
                ex = evaluate(q, idx, ix.score(sims, nbr, 1, 1.0, 0.0)[0])
                msg += f" · top 50 alone: score {sc[0]:.4f} ndcg {sc[1]:.4f} recall {sc[2]:.4f} (nearest title alone {ex[0]:.4f})"
            log(msg)
    log(f"[{NAME}] STE DONE")


if __name__ == "__main__":
    main(sys.argv[1:] or ["rr_train", "dev", "dev_uniform", "holdout", "test"])
