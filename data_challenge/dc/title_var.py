"""Title-only scenario: variants of the title-count scorer, judged on dev / dev_uniform title_only queries.

  uv run python -m dc.title_var
Variants: exact vs normalised title match (accents, punctuation, emoji, spaces, digits kept), playlist weights
(1, log favourites, 1/sqrt(length)), position weight (earlier tracks of a playlist count more).
"""
import re
import unicodedata

import numpy as np

from dc.common import SCEN_ID, Base, Queries, hm, load_hidden, per_query


def norm_title(t):
    t = unicodedata.normalize("NFKD", t.lower())
    t = "".join(c for c in t if not unicodedata.combining(c))
    t = re.sub(r"[^a-z0-9]+", " ", t).strip()
    return t


base = Base("val")
titles = base.titles
exact = base.title_rows()
nmap = {}
for r, t in enumerate(titles):
    if t:
        nmap.setdefault(norm_title(t), []).append(r)
nmap = {k: np.asarray(v, np.int32) for k, v in nmap.items() if k}
favs = np.log1p(base.favs.astype(np.float64))
lens = base.lens


def score(rows, wmode, pmode):
    seqs = [np.asarray(base.row(r)) for r in rows]
    tr = np.concatenate(seqs)
    w = {"one": np.ones(len(rows)), "fav": 1 + favs[rows], "len": 1 / np.sqrt(lens[rows])}[wmode]
    w = np.repeat(w, lens[rows])
    if pmode == "pos":
        w = w / np.sqrt(1 + np.concatenate([np.arange(len(s)) for s in seqs]) / 10.0)
    u, inv = np.unique(tr, return_inverse=True)
    sc = np.bincount(inv, weights=w)
    o = np.lexsort((u, -sc))[:50]
    return u[o]


VARIANTS = [("exact", "one", "-"), ("exact", "fav", "-"), ("exact", "len", "-"), ("exact", "one", "pos"),
            ("norm", "one", "-"), ("norm", "fav", "-"), ("norm", "len", "-"), ("norm", "len", "pos")]
for s in ("dev", "dev_uniform"):
    q = Queries(s)
    hptr, htid = load_hidden(q)
    idx = np.where(q.scen == SCEN_ID["title_only"])[0]
    for match, wmode, pmode in VARIANTS:
        tp, tt, hp, ht, miss = [0], [], [0], [], 0
        for i in idx:
            t = q.titles[i]
            rows = exact.get(t) if match == "exact" else nmap.get(norm_title(t))
            if rows is None:
                rows = exact.get(t)
            if rows is None:
                miss += 1
                top = np.zeros(0, np.int32)
            else:
                if len(rows) > 6000:
                    rows = np.random.default_rng(0).choice(rows, 6000, replace=False)
                top = score(rows, wmode, pmode)
            tt.append(top); tp.append(tp[-1] + len(top))
            h = htid[hptr[i]:hptr[i + 1]]
            ht.append(h); hp.append(hp[-1] + len(h))
        nd, rc = per_query(np.asarray(tp), np.concatenate(tt).astype(np.int32), np.asarray(hp), np.concatenate(ht))
        print(f"[{s}] {match:5s} w={wmode:3s} p={pmode:3s}  score {hm(nd.mean(), rc.mean()):.4f}  ndcg {nd.mean():.4f}  recall {rc.mean():.4f}  no match {miss}", flush=True)
