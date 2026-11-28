"""Generator: title neighbourhood (normalised titles + char n-gram TF-IDF neighbours of the title).

  uv run python -m dc.gen_title_ng [sets...]   -> data/cands/title_ng/<set>.parquet

1. Titles are normalised (accents, punctuation, emojis, spaces) and base playlists are grouped by normalised title.
2. The query title is compared with every distinct normalised title of the base (TF-IDF of char_wb 3-5 grams, cosine);
   the `topk` most similar groups with sim >= `min_sim` are its neighbours (the exact group has sim 1).
3. score(track) = sum over neighbour groups g of
       sim_g^p * (exact_boost if g is the query's own group) / (N_g + lam)^gamma * sum of the weights of the playlists
       of g that contain the track,
   playlist weight = log1p(favs)^fav / len^len_pow (rescaled to mean 1), N_g = weight mass of g,
   then divided by freq^beta (popularity debiasing).
Queries without a title get no candidate. Memory: no playlists x tracks matrix, the base `seq` memmap is read in place.
Environment: DC_PROCS (default 6), DC_TNG_<PARAM>=value overrides one entry of PARAMS (experiments only).
"""
import os
import sys
import unicodedata

import numpy as np
from numba import njit
from sklearn.feature_extraction.text import TfidfVectorizer

from dc.common import TOPN, log, run_generator

PARAMS = dict(
    topk=30,          # neighbour title groups per query (exact group included)
    min_sim=0.4,      # cosine floor for a neighbour group
    min_sim_unk=0.2,  # floor used instead when the normalised title is unknown in the base
    p=4.0,            # weight of a neighbour group = sim^p
    exact_boost=1.0,  # extra factor on the query's own group
    gamma=0.0,        # group mass normalisation exponent: 0 = raw counts, 1 = share of the group's playlists
    lam=10.0,         # shrinkage added to the group mass before normalisation
    beta=0.0,         # popularity debiasing: score / freq^beta
    fav=0.0,          # playlist weight log1p(favs)^fav
    len_pow=0.0,      # playlist weight 1 / len^len_pow
    cap=4000,         # at most this many playlists read per group (evenly spaced, weight rescaled)
)
for _k in list(PARAMS):
    _v = os.environ.get(f"DC_TNG_{_k.upper()}")
    if _v is not None:
        PARAMS[_k] = type(PARAMS[_k])(float(_v))

EMPTY = (np.zeros(0, np.int32), np.zeros(0, np.float32))
KEEP = TOPN + 64                      # rows kept per distinct title before the seeds are removed (seeds <= 25)
_CHAR = {}


def _map_char(ch):
    cat = unicodedata.category(ch)[0]
    if cat in "LN":
        return ch
    if cat == "M":                    # drop Latin/Greek/Cyrillic diacritics, keep the marks other scripts need
        return "" if unicodedata.combining(ch) >= 200 or ch in "︎️" else ch
    return " "                        # punctuation, symbols (emojis), separators, controls


def normalize(title):
    """Lower-case, strip accents, turn punctuation / emojis into spaces, collapse spaces.
    A title made only of symbols (emoji titles) keeps its symbols, so that it still matches itself."""
    s = unicodedata.normalize("NFKD", title).lower()
    out = []
    for ch in s:
        m = _CHAR.get(ch)
        if m is None:
            m = _CHAR[ch] = _map_char(ch)
        out.append(m)
    key = " ".join("".join(out).split())
    if not key:
        key = "".join(ch for ch in s if not ch.isspace() and ch not in "‍︎️")
    return key


@njit(cache=False)
def _accumulate(seq, indptr, order, gptr, rw, groups, gw, cap, buf, touched):
    """buf[tid] += gw[a] * rw[row] for every playlist of every group; returns the number of distinct tids touched."""
    n = 0
    for a in range(len(groups)):
        g = groups[a]
        lo, hi = gptr[g], gptr[g + 1]
        size = hi - lo
        step = 1.0
        if size > cap:
            step = size / cap
        w = gw[a] * step
        pos = 0.0
        while pos < size:
            r = order[lo + np.int64(pos)]
            x = w * rw[r]
            for j in range(indptr[r], indptr[r + 1]):
                t = seq[j]
                if buf[t] == 0.0:
                    touched[n] = t
                    n += 1
                buf[t] += x
            pos += step
    return n


class TitleIndex:
    """Base playlists grouped by normalised title + the TF-IDF matrix of the distinct normalised titles."""

    def __init__(self, base):
        self.seq = np.asarray(base.seq)                  # ndarray view of the memmap, no copy
        self.indptr = base.indptr
        self.freq = base.freq.astype(np.float32)
        self.n_items = base.n_items
        self.favs = base.favs.astype(np.float32)
        self.lens = base.lens.astype(np.float32)
        gid = np.full(base.n_rows, -1, np.int32)
        cache, key2gid = {}, {}
        for r, t in enumerate(base.titles):
            if not t:
                continue
            k = cache.get(t)
            if k is None:
                k = cache[t] = normalize(t)
            if k:
                gid[r] = key2gid.setdefault(k, len(key2gid))
        self.key2gid = key2gid
        self.keys = list(key2gid)
        self.n_groups = len(self.keys)
        rows = np.where(gid >= 0)[0]
        self.order = rows[np.argsort(gid[rows], kind="stable")].astype(np.int32)
        self.gptr = np.zeros(self.n_groups + 1, np.int64)
        np.cumsum(np.bincount(gid[rows], minlength=self.n_groups), out=self.gptr[1:])
        self.gid = gid
        self.vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True, dtype=np.float32)
        X = self.vec.fit_transform(self.keys)            # groups x n-grams, rows L2-normalised
        self.XT = X.T.tocsr()
        self._w = {}
        self._buf = self._touched = None
        log(f"[title_ng] {len(cache):,} raw titles -> {self.n_groups:,} normalised groups, "
            f"{X.shape[1]:,} n-grams, {X.nnz:,} nnz")

    def weights(self, fav, len_pow):
        """(row weights rescaled to mean 1 over titled playlists, weight mass of each group)."""
        k = (fav, len_pow)
        if k not in self._w:
            rw = np.ones(len(self.lens), np.float32)
            if fav:
                rw *= np.log1p(self.favs) ** fav
            if len_pow:
                rw /= np.maximum(self.lens, 1.0) ** len_pow
            m = self.gid >= 0
            rw /= rw[m].mean()
            mass = np.bincount(self.gid[m], weights=rw[m], minlength=self.n_groups).astype(np.float32)
            self._w[k] = (rw, mass)
        return self._w[k]

    def neighbours(self, keys, topk):
        """For each normalised title: (group ids, cosine), the topk most similar groups, best first."""
        S = (self.vec.transform(keys) @ self.XT).tocsr()
        out = []
        for i, key in enumerate(keys):
            g, s = S.indices[S.indptr[i]:S.indptr[i + 1]], S.data[S.indptr[i]:S.indptr[i + 1]]
            if len(g) > topk:
                sel = np.argpartition(-s, topk - 1)[:topk]
                g, s = g[sel], s[sel]
            e = self.key2gid.get(key)
            if e is not None:                            # the exact group is always in, with similarity 1
                keep = g != e
                g, s = np.concatenate([[e], g[keep]]), np.concatenate([[1.0], s[keep]])
            o = np.argsort(-s, kind="stable")
            out.append((g[o].astype(np.int64), np.minimum(s[o], 1.0).astype(np.float32)))
        return out

    def score(self, key, g, s, P, keep=KEEP):
        """Scores of one normalised title given its neighbours (g, s): (tids, scores), the `keep` best."""
        e = self.key2gid.get(key)
        m = s >= (P["min_sim"] if e is not None else P["min_sim_unk"])
        g, s = g[m][:int(P["topk"])], s[m][:int(P["topk"])]
        if len(g) == 0:
            return EMPTY
        rw, mass = self.weights(P["fav"], P["len_pow"])
        gw = s.astype(np.float64) ** P["p"]
        if e is not None:
            gw[g == e] *= P["exact_boost"]
        if P["gamma"]:
            gw /= (mass[g] + P["lam"]) ** P["gamma"]
        if self._buf is None:                            # per process, pages are committed only when touched
            self._buf = np.zeros(self.n_items, np.float32)
            self._touched = np.empty(self.n_items, np.int32)
        n = _accumulate(self.seq, self.indptr, self.order, self.gptr, rw, g, gw.astype(np.float32),
                        int(P["cap"]), self._buf, self._touched)
        tids = self._touched[:n].copy()
        sc = self._buf[tids]
        self._buf[tids] = 0.0
        if P["beta"]:
            sc = sc / self.freq[tids] ** P["beta"]
        if n > keep:
            sel = np.argpartition(-sc, keep - 1)[:keep]
            tids, sc = tids[sel], sc[sel]
        return tids, sc.astype(np.float32)

    def warm(self):
        """Compile the numba kernel (before the fork)."""
        buf, touched = np.zeros(self.n_items, np.float32), np.empty(16, np.int32)
        _accumulate(self.seq, self.indptr, self.order, self.gptr, np.zeros(len(self.lens), np.float32),
                    np.zeros(0, np.int64), np.zeros(0, np.float32), 1, buf, touched)


def make_worker(base, params=None):
    P = dict(PARAMS, **(params or {}))
    index = TitleIndex(base)
    index.weights(P["fav"], P["len_pow"])
    index.warm()

    def fn(chunk):
        keys = {}
        for _, _, title, _ in chunk:
            if title:
                k = normalize(title)
                if k:
                    keys.setdefault(k, None)
        names = list(keys)
        if names:
            for k, (g, s) in zip(names, index.neighbours(names, int(P["topk"]))):
                keys[k] = index.score(k, g, s, P)
        res = []
        for _, _, title, _ in chunk:
            k = normalize(title) if title else ""
            res.append(keys[k] if k else EMPTY)
        return res
    return fn


if __name__ == "__main__":
    log(f"[title_ng] params {PARAMS}")
    run_generator("title_ng", make_worker, sets=sys.argv[1:] or None, procs=int(os.environ.get("DC_PROCS", "6")), chunk=100)
