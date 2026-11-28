"""Re-ranker features (version v1) for the top-N candidates of the neighbourhood generator.

One row per (query, candidate). Writes data/feats/<ver>/<set>.X.npy (float32 [rows, features]) and <set>.keys.npz
(qid, tid, ptr over the query order of dc.common.Queries, and label for rr_train / dev / dev_uniform only:
holdout, lock and test are built without ever reading the hidden tracks).

Leak rules: every statistic comes from the base of the set (`val` for validation sets: no held-out playlist inside;
`full` for the test) and from the visible tracks of the query. Nothing is computed from hidden tracks.

  uv run python -m dc.feats [sets...]         env: N_CAND (500), MAIN (knn_ref), VER (v1), MAX_Q (all)
"""
import os
import sys

import numpy as np

from dc.common import ALL_SETS, DATA, FEATS, KEY, Base, Queries, hits_of, load_cands, load_hidden, log, mode_of

N_CAND = int(os.environ.get("N_CAND", 500))
MAIN = os.environ.get("MAIN", "knn_ref")
VER = os.environ.get("VER", "v1")
MAX_Q = int(os.environ.get("MAX_Q", 0))
LABELLED = ("rr_train", "dev", "dev_uniform")

FEATURES = [
    "knn_score", "knn_rank", "knn_rel_max", "knn_share", "knn_rel_50",          # neighbourhood
    "title_cnt", "title_share", "title_rank", "n_title_pl",                     # exact-title counts
    "log_freq", "poprank", "has_cf", "log_artist_freq", "log_album_freq",       # candidate
    "cos_centroid", "cos_last", "cos_max", "cos_last3",                         # candidate x visible tracks (embeddings)
    "same_artist_last", "same_album_last", "n_same_artist", "n_same_album", "share_same_artist",
    "scen", "n_seeds", "seed_mean_log_freq", "seed_artist_div", "knn_top", "knn_s50_rel", "n_cands",   # query
]
F = {n: i for i, n in enumerate(FEATURES)}

_meta = {}


def meta():
    if not _meta:
        d = DATA / "meta"
        _meta.update(artist=np.load(d / "artist.npy"), album=np.load(d / "album.npy"), poprank=np.load(d / "poprank.npy"),
                     cf=np.load(d / "cf.npy", mmap_mode="r"), cf_norm=np.load(d / "cf_norm.npy"))
    return _meta


def unit(codes, norms):
    e = codes.astype(np.float32)
    return e / np.maximum(norms, 1e-9)[:, None]


def build(set_name):
    q = Queries(set_name)
    if MAX_Q and MAX_Q < q.n:
        q.n = MAX_Q
        q.qid, q.scen, q.titles = q.qid[:MAX_Q], q.scen[:MAX_Q], q.titles[:MAX_Q]
        q.seed_ptr = q.seed_ptr[:MAX_Q + 1]
        q.seed_tid = q.seed_tid[:q.seed_ptr[-1]]
    base = Base(mode_of(set_name))
    m = meta()
    artist, album, cf, cf_norm = m["artist"], m["album"], m["cf"], m["cf_norm"]
    freq = base.freq.astype(np.float64)
    ptr, tid, score = load_cands(MAIN, q, n=N_CAND)
    R, nq = len(tid), q.n
    cnt = np.diff(ptr)
    r = np.repeat(np.arange(nq), cnt)
    pos = np.arange(R) - ptr[r]
    X = np.full((R, len(FEATURES)), np.nan, np.float32)

    # ---- neighbourhood score shape
    nonempty = cnt > 0
    qmax = np.zeros(nq); qmax[nonempty] = score[ptr[:-1][nonempty]]
    qsum = np.bincount(r, weights=score, minlength=nq)
    s50 = np.zeros(nq); has50 = cnt > 50; s50[has50] = score[ptr[:-1][has50] + 49]
    X[:, F["knn_score"]] = score
    X[:, F["knn_rank"]] = pos
    X[:, F["knn_rel_max"]] = score / np.maximum(qmax[r], 1e-12)
    X[:, F["knn_share"]] = score / np.maximum(qsum[r], 1e-12)
    X[:, F["knn_rel_50"]] = score / np.maximum(s50[r], 1e-12) * has50[r]
    X[:, F["knn_top"]] = qmax[r]
    X[:, F["knn_s50_rel"]] = (s50 / np.maximum(qmax, 1e-12))[r]
    X[:, F["n_cands"]] = cnt[r]

    # ---- exact-title counts of the candidate
    tptr, ttid, tscore = load_cands("title_exact", q)
    tr = np.repeat(np.arange(nq), np.diff(tptr))
    tkey = tr * KEY + ttid
    o = np.argsort(tkey)
    tkey_s, tscore_s, tpos_s = tkey[o], tscore[o], (np.arange(len(ttid)) - tptr[tr])[o]
    key = r * KEY + tid
    j = np.clip(np.searchsorted(tkey_s, key), 0, max(len(tkey_s) - 1, 0))
    found = (tkey_s[j] == key) if len(tkey_s) else np.zeros(R, bool)
    title_rows = base.title_rows()
    n_title = np.asarray([len(title_rows.get(t, ())) if t is not None else 0 for t in q.titles], np.float64)
    X[:, F["title_cnt"]] = np.where(found, tscore_s[j] if len(tkey_s) else 0, 0)
    X[:, F["title_share"]] = X[:, F["title_cnt"]] / np.maximum(n_title[r], 1)
    X[:, F["title_rank"]] = np.where(found, tpos_s[j] if len(tkey_s) else 0, 2000)
    X[:, F["n_title_pl"]] = n_title[r]
    del tkey, tkey_s, tscore_s, tpos_s, o, j, found

    # ---- candidate
    valid = artist >= 0
    art_freq = np.bincount(artist[valid], weights=freq[valid])
    valid_al = album >= 0
    alb_freq = np.bincount(album[valid_al], weights=freq[valid_al])
    ca, cal = artist[tid], album[tid]
    X[:, F["log_freq"]] = np.log1p(freq[tid])
    X[:, F["poprank"]] = m["poprank"][tid]
    X[:, F["has_cf"]] = cf_norm[tid] > 0
    X[:, F["log_artist_freq"]] = np.where(ca >= 0, np.log1p(art_freq[np.maximum(ca, 0)]), np.nan)
    X[:, F["log_album_freq"]] = np.where(cal >= 0, np.log1p(alb_freq[np.maximum(cal, 0)]), np.nan)

    # ---- query
    ns = q.n_seeds()
    X[:, F["scen"]] = q.scen[r]
    X[:, F["n_seeds"]] = ns[r]
    slf = np.zeros(nq); sdiv = np.zeros(nq)

    # ---- candidate x visible tracks, one query at a time
    out = np.full((R, 9), np.nan, np.float32)
    for i in range(nq):
        a, b = ptr[i], ptr[i + 1]
        s = q.seeds(i)
        if len(s) == 0 or a == b:
            continue
        sa, sal = artist[s], album[s]
        slf[i] = np.log1p(freq[s]).mean()
        sdiv[i] = len(np.unique(sa)) / len(s)
        c = tid[a:b]
        cai, cali = ca[a:b], cal[a:b]
        sa2 = np.where(sa >= 0, sa, -2); sal2 = np.where(sal >= 0, sal, -2)
        nsa = (cai[:, None] == sa2[None, :]).sum(1)
        out[a:b, 4] = cai == sa2[-1]
        out[a:b, 5] = cali == sal2[-1]
        out[a:b, 6] = nsa
        out[a:b, 7] = (cali[:, None] == sal2[None, :]).sum(1)
        out[a:b, 8] = nsa / len(s)
        sn = cf_norm[s]
        ok = sn > 0
        if ok.any():
            cn = cf_norm[c]
            cok = cn > 0
            if cok.any():
                Ec = unit(cf[np.sort(c[cok])], cf_norm[np.sort(c[cok])])
                back = np.argsort(np.argsort(c[cok]))             # memmap read in sorted order, then restore
                Ec = Ec[back]
                Es = unit(cf[s[ok]], sn[ok])
                sims = Ec @ Es.T
                cen = Es.sum(0); cen /= max(np.linalg.norm(cen), 1e-9)
                idx = np.where(cok)[0] + a
                out[idx, 0] = Ec @ cen
                if ok[-1]:
                    out[idx, 1] = sims[:, -1]
                out[idx, 2] = sims.max(1)
                out[idx, 3] = sims[:, -3:].mean(1)
    for k, name in enumerate(["cos_centroid", "cos_last", "cos_max", "cos_last3", "same_artist_last", "same_album_last",
                              "n_same_artist", "n_same_album", "share_same_artist"]):
        X[:, F[name]] = out[:, k]
    X[:, F["seed_mean_log_freq"]] = slf[r]
    X[:, F["seed_artist_div"]] = sdiv[r]

    d = FEATS / VER
    d.mkdir(parents=True, exist_ok=True)
    np.save(d / f"{set_name}.X.npy", X)
    keys = dict(qid=q.qid, ptr=ptr, tid=tid)
    if set_name in LABELLED:
        hptr, htid = load_hidden(q)
        hit, _, _ = hits_of(ptr, tid, hptr, htid)
        keys["label"] = hit.astype(np.int8)
        log(f"[{VER}] {set_name}: positives {hit.mean():.4f} of rows, {np.bincount(r, weights=hit, minlength=nq).astype(bool).mean():.3f} of queries have one")
    np.savez(d / f"{set_name}.keys.npz", **keys)
    log(f"[{VER}] {set_name}: {nq:,} queries, {R:,} rows, {len(FEATURES)} features")


if __name__ == "__main__":
    for s in sys.argv[1:] or ALL_SETS:
        build(s)
