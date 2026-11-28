"""Playlist-kNN on the FULL train, local validation with the test scenario mix, then a first CSV.

Neighbourhood recipe (re-implemented from the published description of Kelen et al., RecSys Challenge 2018):
  query-side item weight w_i = 1 / ((f_i - 1)^rho + 1), similarity normalised by neighbour length^a,
  keep the top-K neighbours, amplify (s / max)^alpha, score a track by the sum over neighbours containing it.
Title-only playlists fall back to track counts among train playlists with the same exact title.

Run from the repo root (needs data/cache from build_cache.py):
  uv run --with pyarrow --with numpy --with scipy python data_challenge/eda/knn_full.py [out.csv]
"""
import csv
import os
import sys
import time
from collections import defaultdict

import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq
import scipy.sparse as sp

T0 = time.time()
def log(*a):
    print(f"[{time.time() - T0:5.0f}s]", *a, flush=True)

CACHE = "data/cache"
TEST = "data/playlists/test-input/playlists_test_input-000000000000.parquet"
N_VAL = int(os.environ.get("N_VAL", 3000))
OUT = sys.argv[1] if len(sys.argv) > 1 else None
rng = np.random.default_rng(2026)

# ---------- load the integer cache
pl = pq.read_table(f"{CACHE}/playlists.parquet", columns=["pid", "title"]).sort_by("pid")
titles = pl["title"].to_pylist()
n_pl = len(titles)
td = pq.read_table(f"{CACHE}/tracks_dict.parquet").sort_by("tid")
freq = td["freq"].to_numpy().astype(np.float64)
song_ids = td["song_id"].combine_chunks()
n_items = len(freq)
it = pq.read_table(f"{CACHE}/interactions.parquet")
pid, pos, tid = it["pid"].to_numpy(), it["pos"].to_numpy(), it["tid"].to_numpy()
del it
order = np.lexsort((pos, pid))
seq = tid[order].astype(np.int32)                      # tracks of each playlist, in playlist order
lens = np.bincount(pid, minlength=n_pl)
indptr = np.zeros(n_pl + 1, np.int32)
np.cumsum(lens, out=indptr[1:])
del pid, pos, tid, order
M = sp.csr_matrix((np.ones(len(seq), np.float32), seq, indptr), shape=(n_pl, n_items))
log(f"loaded: {n_pl:,} playlists, {n_items:,} tracks, {len(seq):,} interactions")

title_rows = defaultdict(list)
for p, t in enumerate(titles):
    title_rows[t].append(p)
title_rows = {t: np.asarray(r, np.int32) for t, r in title_rows.items()}
POP = np.arange(400, dtype=np.int32)                   # tid is sorted by decreasing frequency

# ---------- validation split that mirrors the public test
SCEN = [("title_only", 0, True, False, 702), ("title+1", 1, True, False, 682), ("5_notitle", 5, False, False, 710),
        ("10_notitle", 10, False, False, 722), ("title+10", 10, True, False, 3500), ("title+25rand", 25, True, True, 684)]
is_val = np.zeros(n_pl, bool)
cases = []                                             # (scenario, seeds, hidden, title or None)
for name, k, use_title, rand, share in SCEN:
    pool = np.where((lens > max(k, 4)) & (lens <= 250) & ~is_val)[0]   # test playlists are always longer than their seeds
    for g in rng.choice(pool, round(N_VAL * share / 7000), replace=False):
        is_val[g] = True
        arr = seq[indptr[g]:indptr[g + 1]]
        if rand:
            m = np.zeros(len(arr), bool)
            m[rng.choice(len(arr), k, replace=False)] = True
            seeds, hidden = arr[m], arr[~m]
        else:
            seeds, hidden = arr[:k], arr[k:]
        cases.append((name, seeds, hidden, titles[g] if use_title else None))
log(f"validation: {len(cases)} playlists")

def set_base(exclude):
    """(Re)build the items x playlists view, with held-out playlists zeroed so they cannot be their own neighbours."""
    global MT
    M.data[:] = 1.0
    for g in np.where(exclude)[0]:
        M.data[indptr[g]:indptr[g + 1]] = 0.0
    MT = M.T.tocsr()

def knn(queries, K, rho, alpha, a=0.5, posw=0.0, batch=250):
    w = (1.0 / (np.maximum(freq - 1.0, 0.0) ** rho + 1.0)).astype(np.float32)
    norm = (np.maximum(lens, 1) ** a).astype(np.float32)
    out = []
    for b0 in range(0, len(queries), batch):
        qs = queries[b0:b0 + batch]
        sizes = [len(s) for s in qs]
        if sum(sizes) == 0:
            out.extend([(np.zeros(0, np.int32), np.zeros(0, np.float32))] * len(qs))
            continue
        cols = np.concatenate(qs)
        vals = w[cols]
        if posw:
            vals = vals * np.concatenate([1.0 + posw * (np.arange(n) + 1) / max(n, 1) for n in sizes]).astype(np.float32)
        Q = sp.csr_matrix((vals, (np.repeat(np.arange(len(qs)), sizes), cols)), shape=(len(qs), n_items))
        S = (Q @ MT).tocsr()
        S.data /= norm[S.indices]
        nd, ni, nptr = [], [], [0]
        for r in range(len(qs)):
            d, i = S.data[S.indptr[r]:S.indptr[r + 1]], S.indices[S.indptr[r]:S.indptr[r + 1]]
            keep = d > 0
            d, i = d[keep], i[keep]
            if len(d) > K:
                sel = np.argpartition(-d, K - 1)[:K]
                d, i = d[sel], i[sel]
            if len(d):
                d = (d / d.max()) ** alpha
            nd.append(d); ni.append(i); nptr.append(nptr[-1] + len(d))
        Sk = sp.csr_matrix((np.concatenate(nd), np.concatenate(ni), np.asarray(nptr)), shape=S.shape)
        P = (Sk @ M).tocsr()
        for r in range(len(qs)):
            out.append((P.indices[P.indptr[r]:P.indptr[r + 1]].copy(), P.data[P.indptr[r]:P.indptr[r + 1]].copy()))
    return out

def title_counts(title, exclude):
    rows = title_rows.get(title)
    if rows is None:
        return np.zeros(0, np.int32), np.zeros(0, np.float32)
    rows = rows[~exclude[rows]]
    if len(rows) > 4000:
        rows = np.random.default_rng(len(rows)).choice(rows, 4000, replace=False)
    if len(rows) == 0:
        return np.zeros(0, np.int32), np.zeros(0, np.float32)
    u, c = np.unique(np.concatenate([seq[indptr[r]:indptr[r + 1]] for r in rows]), return_counts=True)
    return u.astype(np.int32), c.astype(np.float32)

def merge(c1, v1, c2, v2, lam):
    if len(c1) == 0:
        return c2, v2
    if len(c2) == 0 or lam == 0:
        return c1, v1
    cols = np.concatenate([c1, c2])
    vals = np.concatenate([v1 / v1.max(), lam * np.sqrt(v2) / np.sqrt(v2.max())])
    u, inv = np.unique(cols, return_inverse=True)
    out = np.zeros(len(u), np.float32)
    np.add.at(out, inv, vals)
    return u, out

def top50(cols, vals, seeds, fills):
    res = []
    if len(cols):
        m = (vals > 0) & ~np.isin(cols, seeds)
        cols, vals = cols[m], vals[m]
        k = min(50, len(cols))
        if k:
            sel = np.argpartition(-vals, k - 1)[:k]
            res = cols[sel[np.argsort(-vals[sel], kind="stable")]].tolist()
    if len(res) < 50:
        have = set(res) | set(np.asarray(seeds).tolist())
        for fc, fv in fills:
            for c in fc[np.argsort(-fv, kind="stable")].tolist():
                if c not in have:
                    res.append(c); have.add(c)
                    if len(res) == 50:
                        return np.asarray(res)
    return np.asarray(res[:50])

W = 1 / np.log2(np.arange(2, 52))
def metric(top, hidden):
    hit = np.isin(top, hidden)
    return (hit @ W[:len(top)]) / W[:min(50, len(hidden))].sum(), hit.sum() / len(hidden)

def hm(a, b):
    return 2 * a * b / (a + b) if a + b else 0.0

def recommend(queries, cfg, exclude):
    """queries: list of (seeds, title or None). cfg: dict(K, rho, alpha, posw, lam)."""
    cands = knn([s for s, _ in queries], cfg["K"], cfg["rho"], cfg["alpha"], posw=cfg.get("posw", 0.0))
    tops = []
    pop = (POP, -np.arange(len(POP), dtype=np.float32))
    for (seeds, title), (c, v) in zip(queries, cands):
        tc, tv = title_counts(title, exclude) if title is not None else (np.zeros(0, np.int32), np.zeros(0, np.float32))
        c, v = merge(c, v, tc, tv, cfg.get("lam", 0.0))
        tops.append(top50(c, v, seeds, [(tc, tv), pop]))
    return tops

# ---------- evaluate a small grid
set_base(is_val)
log("base matrix ready")
GRID = {
    "K300_a1":        dict(K=300, rho=0.4, alpha=1),
    "K1000_a2":       dict(K=1000, rho=0.4, alpha=2),
    "K3000_a2":       dict(K=3000, rho=0.4, alpha=2),
    "K8000_a2":       dict(K=8000, rho=0.4, alpha=2),
    "K3000_a3":       dict(K=3000, rho=0.4, alpha=3),
    "K3000_a2_pos1":  dict(K=3000, rho=0.4, alpha=2, posw=1.0),
    "K3000_a2_t.07":  dict(K=3000, rho=0.4, alpha=2, lam=0.07),
    "K3000_a2_t.25":  dict(K=3000, rho=0.4, alpha=2, lam=0.25),
}
if os.environ.get("GRID"):
    GRID = {k: GRID[k] for k in os.environ["GRID"].split(",")}
queries = [(s, t) for _, s, _, t in cases]
if os.environ.get("CANDREC"):
    # Stage-1 ceiling: share of hidden tracks found in the top-N kNN candidates (union with title counts when seeds are few)
    cfg = GRID[next(iter(GRID))]
    raw = knn([s for s, _ in queries], cfg["K"], cfg["rho"], cfg["alpha"])
    Ns = (50, 100, 200, 300, 500, 1000, 2000)
    acc = defaultdict(lambda: defaultdict(list))
    for (name, seeds, hidden, title), (c, v) in zip(cases, raw):
        tc, tv = title_counts(title, is_val) if title is not None else (np.zeros(0, np.int32), np.zeros(0, np.float32))
        c, v = merge(c, v, tc, tv, 0.07)
        m = ~np.isin(c, seeds)
        c, v = c[m], v[m]
        order = c[np.argsort(-v, kind="stable")]
        hs = set(hidden.tolist())
        for N in Ns:
            acc[name][N].append(len(hs.intersection(order[:N].tolist())) / len(hidden))
        acc[name]["pool"].append(len(c))
    print("candidate recall (share of hidden tracks inside the top-N candidates):")
    print("  %-13s %6s " % ("scenario", "pool") + " ".join("@%-5d" % N for N in Ns))
    for name, *_ in SCEN:
        print("  %-13s %6d " % (name, np.median(acc[name]["pool"])) + " ".join("%.3f " % np.mean(acc[name][N]) for N in Ns))
    allN = {N: np.mean([x for name in acc for x in acc[name][N]]) for N in Ns}
    print("  %-13s %6s " % ("ALL", "") + " ".join("%.3f " % allN[N] for N in Ns))
    sys.exit(0)
table = {}
for cname, cfg in GRID.items():
    t = time.time()
    tops = recommend(queries, cfg, is_val)
    per = defaultdict(list)
    for (name, _, hidden, _), top in zip(cases, tops):
        per[name].append(metric(top, hidden))
    table[cname] = {name: np.asarray(v) for name, v in per.items()}
    if os.environ.get("DUMP") and cname == next(iter(GRID)):
        np.savez(os.environ["DUMP"], scen=np.asarray([n for n, *_ in cases]),
                 n_seeds=np.asarray([len(s) for _, s, _, _ in cases]), n_hidden=np.asarray([len(h) for _, _, h, _ in cases]),
                 ndcg=np.asarray([metric(t, h)[0] for (_, _, h, _), t in zip(cases, tops)]),
                 rec=np.asarray([metric(t, h)[1] for (_, _, h, _), t in zip(cases, tops)]))
    allv = np.concatenate(list(table[cname].values()))
    row = "  ".join(f"{name}={hm(v[:, 0].mean(), v[:, 1].mean()):.4f}" for name, v in table[cname].items())
    log(f"{cname:14s} ALL={hm(allv[:, 0].mean(), allv[:, 1].mean()):.4f} (ndcg {allv[:, 0].mean():.4f} rec {allv[:, 1].mean():.4f})  {row}  [{time.time() - t:.0f}s]")

best = {}
for name, *_ in SCEN:
    best[name] = max(GRID, key=lambda c: hm(table[c][name][:, 0].mean(), table[c][name][:, 1].mean()))
mix = np.concatenate([table[best[name]][name] for name, *_ in SCEN])
log("best config per scenario:", best)
log(f"per-scenario mix: ALL={hm(mix[:, 0].mean(), mix[:, 1].mean()):.4f} (ndcg {mix[:, 0].mean():.4f} rec {mix[:, 1].mean():.4f}) on {len(mix)} playlists")

# ---------- first submission: refit on everything, predict the 7,000 test playlists
if OUT:
    set_base(np.zeros(n_pl, bool))
    none = np.zeros(n_pl, bool)
    test_tbl = pq.read_table(TEST)
    test = test_tbl.to_pylist()
    tr = test_tbl["tracks"].combine_chunks()
    offs = tr.offsets.to_numpy()
    flat = pc.fill_null(pc.index_in(tr.values, value_set=song_ids), -1).to_numpy()   # -1 = seed unseen in train
    log(f"test seeds unseen in train: {(flat < 0).mean():.3f}")
    by_scen = defaultdict(list)
    for i, r in enumerate(test):
        has_title = bool((r["title"] or "").strip())
        k = len(r["tracks"])
        name = {(True, 0): "title_only", (True, 1): "title+1", (False, 5): "5_notitle", (False, 10): "10_notitle",
                (True, 10): "title+10", (True, 25): "title+25rand"}[(has_title, k)]
        known = flat[offs[i]:offs[i + 1]]
        known = known[known >= 0].astype(np.int32)
        by_scen[name].append((i, known, r["title"] if has_title else None))
    preds = [None] * len(test)
    for name, items in by_scen.items():
        tops = recommend([(s, t) for _, s, t in items], GRID[best[name]], none)
        for (i, _, _), top in zip(items, tops):
            preds[i] = top
        log(f"predicted {name}: {len(items)} playlists with {best[name]}")
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8", newline="") as f:
        wr = csv.writer(f, lineterminator="\n")
        wr.writerow(("playlist_id", "rank", "track_id"))
        for r, top in zip(test, preds):
            ids = song_ids.take(pa.array(top, pa.int64())).to_pylist()
            wr.writerows((r["playlist_id"], rank, s) for rank, s in enumerate(ids, 1))
    log(f"wrote {OUT}")
