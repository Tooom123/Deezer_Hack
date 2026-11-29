"""S5: title -> sentence-embedding neighbour titles -> vote of their tracks (recipe of the scout's dc/scout_title_emb.py,
copied under the S5 prefix so it can score any list of titles, including rr_train queries replayed as « titre seul »).

  score(t) = sum over the K nearest distinct base titles u of w(u) * share(t | u),
  w(u) = exp((sim(u) - sim_max) / tau) * n(u)^delta, normalised; share cut to each title's CAP best tracks.
Two variants are returned: the scout's tuned one (K=30, tau=0.03, delta=0.5) and a wide one for recall (K=200, tau=0.1).
"""
import os

import numpy as np
import scipy.sparse as sp

from dc.common import Base, log

MODEL = os.environ.get("STE_MODEL", "intfloat/multilingual-e5-base")
CAP = int(os.environ.get("STE_CAP", 3000))
TOP = 500
VARIANTS = [(30, 0.03, 0.5), (200, 0.1, 0.5)]
KMAX = 200


def embed(texts, enc):
    import torch
    tok, mod, dev = enc
    out = []
    with torch.no_grad():
        for i in range(0, len(texts), 1024):
            b = tok(["query: " + t for t in texts[i:i + 1024]], padding=True, truncation=True, max_length=32,
                    return_tensors="pt").to(dev)
            h = mod(**b).last_hidden_state
            m = b["attention_mask"].unsqueeze(-1).to(h.dtype)
            e = (h * m).sum(1) / m.sum(1)
            out.append(torch.nn.functional.normalize(e.float(), dim=1))
    return torch.cat(out)


def ste_lists(mode, titles, variants=None):
    """{title: [(tids, scores) per variant] + [top similarity]} for each distinct title of `titles`."""
    import torch
    if mode not in _IDX:
        _IDX.clear()
        _IDX[mode] = index(mode)
    names, n, T, E, enc = _IDX[mode]
    uq = list(dict.fromkeys(t or "" for t in titles))
    out = {t: [] for t in uq}
    for lo in range(0, len(uq), 4096):
        chunk = uq[lo:lo + 4096]
        Q = embed(chunk, enc)
        s, j = torch.topk(Q @ E.T, min(KMAX, E.shape[0]), dim=1)
        s, j = s.cpu().numpy(), j.cpu().numpy()
        for kk, tau, delta in (variants or VARIANTS):
            ss, jj = s[:, :kk], j[:, :kk]
            w = np.exp((ss - ss[:, :1]) / tau) * n[jj] ** delta
            w /= w.sum(1, keepdims=True)
            W = sp.csr_matrix((w.ravel(), jj.ravel(), np.arange(0, len(chunk) * kk + 1, kk)), shape=(len(chunk), len(names)))
            R = (W @ T).tocsr()
            for i, t in enumerate(chunk):
                a, b = R.indptr[i], R.indptr[i + 1]
                d, c = R.data[a:b], R.indices[a:b]
                if len(d) > TOP:
                    j2 = np.argpartition(-d, TOP)[:TOP]
                    d, c = d[j2], c[j2]
                o = np.argsort(c)
                out[t].append((c[o].astype(np.int32), d[o].astype(np.float64)))
        for i, t in enumerate(chunk):
            out[t].append(float(s[i, 0]))
    log(f"[s5_ste] base {mode}: {len(uq):,} query titles scored")
    return out


_IDX = {}


def index(mode):
    import torch
    from transformers import AutoModel, AutoTokenizer
    dev = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    enc = (AutoTokenizer.from_pretrained(MODEL), AutoModel.from_pretrained(MODEL).to(dev).eval().half(), dev)
    base = Base(mode)
    ids, names = {}, []
    row_t = np.full(base.n_rows, -1, np.int64)
    for r, t in enumerate(base.titles):
        if t:
            if t not in ids:
                ids[t] = len(names)
                names.append(t)
            row_t[r] = ids[t]
    n = np.bincount(row_t[row_t >= 0], minlength=len(names)).astype(np.float64)
    rr = np.repeat(row_t, base.lens)
    seq = np.asarray(base.seq)
    k = rr >= 0
    T = sp.csr_matrix((np.ones(k.sum(), np.float32), (rr[k], seq[k])), shape=(len(names), base.n_items))
    T.sum_duplicates()
    data, ind, ptr = [], [], [0]
    for i in range(T.shape[0]):
        a, b = T.indptr[i], T.indptr[i + 1]
        d, c = T.data[a:b], T.indices[a:b]
        if len(d) > CAP:
            j = np.argpartition(-d, CAP)[:CAP]
            d, c = d[j], c[j]
        data.append(d / n[i]); ind.append(c); ptr.append(ptr[-1] + len(d))
    T = sp.csr_matrix((np.concatenate(data), np.concatenate(ind), np.array(ptr)), shape=T.shape)
    del seq, rr
    E = embed(names, enc)
    log(f"[s5_ste] base {mode}: {len(names):,} titles embedded")
    return names, n, T, E, enc
