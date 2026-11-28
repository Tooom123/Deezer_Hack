"""Calibration on ONE train shard (about 1/6 of train): official metric, test-like masking.
Models: global popularity, exact-title popularity, playlist-kNN (IDF cosine), kNN + title blend.
Prints aggregates only."""
import sys
import time
from collections import defaultdict
import numpy as np
import pyarrow.compute as pc
import pyarrow.parquet as pq
import scipy.sparse as sp

path = sys.argv[1]
N_VAL = 3000
rng = np.random.default_rng(2026)
t0 = time.time()
t = pq.read_table(path, columns=["title", "tracks", "nb_tracks", "nb_favorites", "nb_distinct_artists", "nb_distinct_albums"])
tr = t["tracks"].combine_chunks()
offsets = tr.offsets.to_numpy().astype(np.int64)
enc = pc.dictionary_encode(tr.values)
idx = enc.indices.to_numpy().astype(np.int32)
n_items = len(enc.dictionary)
n = len(offsets) - 1
lens = np.diff(offsets)
titles = t["title"].to_pylist()
nb_tracks = t["nb_tracks"].to_numpy()
fav = t["nb_favorites"].to_numpy()
print("playlists=%d items=%d interactions=%d (%.0fs)" % (n, n_items, len(idx), time.time() - t0))
print("nb_tracks == len(tracks): %.4f ; nb_tracks > len: %.4f ; max nb_tracks=%d ; max len=%d" % (
    (nb_tracks == lens).mean(), (nb_tracks > lens).mean(), nb_tracks.max(), lens.max()))
print("nb_favorites: median=%d p90=%d p99=%d max=%d ; ==0: %.3f" % (np.median(fav), *np.percentile(fav, [90, 99]).astype(int), fav.max(), (fav == 0).mean()))
na, nal = t["nb_distinct_artists"].to_numpy(), t["nb_distinct_albums"].to_numpy()
ok = lens > 0
print("artists/track median=%.2f ; albums/track median=%.2f ; single-artist playlists: %.3f" % (
    np.median(na[ok] / lens[ok]), np.median(nal[ok] / lens[ok]), (na[ok] == 1).mean()))

# --- split with the public test mix
SCEN = [("title_only", 0, True, False, 702), ("title+1", 1, True, False, 682), ("5_notitle", 5, False, False, 710),
        ("10_notitle", 10, False, False, 722), ("title+10", 10, True, False, 3500), ("title+25rand", 25, True, True, 684)]
probs = np.array([s[4] for s in SCEN], dtype=float); probs /= probs.sum()
val = rng.choice(np.where(lens >= 2)[0], N_VAL, replace=False)
is_val = np.zeros(n, bool); is_val[val] = True
train_rows = np.where(~is_val)[0]
row_of = np.full(n, -1, np.int64); row_of[train_rows] = np.arange(len(train_rows))

keep = np.repeat(~is_val, lens)
rows = np.repeat(row_of, lens)[keep]
M = sp.csr_matrix((np.ones(keep.sum(), np.float32), (rows, idx[keep])), shape=(len(train_rows), n_items))
M.data[:] = 1.0
df = np.asarray(M.sum(axis=0)).ravel()
idf = np.log1p(len(train_rows) / np.maximum(df, 1)).astype(np.float32)
idf[df == 0] = 0
pop_order = np.argsort(-df, kind="stable")
Mw = M.multiply(idf).tocsr()                      # idf-weighted rows
norm = np.sqrt(np.asarray(Mw.multiply(Mw).sum(axis=1)).ravel()) + 1e-9
MwT = Mw.T.tocsr()                                # items x playlists
title_rows = defaultdict(list)
for r, g in enumerate(train_rows):
    title_rows[titles[g]].append(r)
print("matrix built: %s nnz=%d (%.0fs)" % (M.shape, M.nnz, time.time() - t0))

W = 1 / np.log2(np.arange(2, 52))
def metrics(top, hidden):
    hit = np.isin(top, hidden)
    return (hit @ W[:len(top)]) / W[:min(50, len(hidden))].sum(), hit.sum() / len(hidden)

def top50(scores, seeds):
    scores = scores.copy()
    scores[seeds] = -np.inf
    k = np.argpartition(-scores, 50)[:50]
    return k[np.argsort(-scores[k], kind="stable")]

pop_score = df.astype(np.float32) / df.max()
results = defaultdict(lambda: defaultdict(list))
cases = []
for g in val:
    name, count, use_title, rand, _ = SCEN[rng.choice(len(SCEN), p=probs)]
    arr = idx[offsets[g]:offsets[g + 1]]
    count = min(count, len(arr) - 1)
    if rand and count == 25:
        pos = np.sort(rng.choice(len(arr), 25, replace=False))
        mask = np.zeros(len(arr), bool); mask[pos] = True
        seeds, hidden = arr[mask], arr[~mask]
    else:
        seeds, hidden = arr[:count], arr[count:]
    cases.append((name, seeds, hidden, titles[g] if use_title else None))

K, ALPHA, POWER = 300, 0.6, 2.0
tk = time.time()
for name, seeds, hidden, title in cases:
    out = {}
    out["pop"] = top50(pop_score, seeds)
    # exact-title popularity
    ts = None
    if title is not None and title in title_rows:
        rws = title_rows[title]
        ts = np.asarray(M[rws].sum(axis=0)).ravel().astype(np.float32) / len(rws)
        out["title"] = top50(ts + 1e-4 * pop_score, seeds)
    else:
        out["title"] = out["pop"]
    # playlist kNN
    ks = None
    if len(seeds):
        q = sp.csr_matrix((idf[seeds], (np.zeros(len(seeds), np.int32), seeds)), shape=(1, n_items))
        sim = np.asarray((q @ MwT).todense()).ravel() / norm ** (2 * ALPHA)
        if (sim > 0).sum() > 0:
            kk = min(K, int((sim > 0).sum()))
            nb = np.argpartition(-sim, kk - 1)[:kk]
            w = sim[nb] ** POWER
            ks = (sp.csr_matrix((w, (np.zeros(kk, np.int32), nb)), shape=(1, M.shape[0])) @ M).toarray().ravel()
            ks = ks / (ks.max() + 1e-12)
    out["knn"] = top50(ks + 1e-4 * pop_score, seeds) if ks is not None else out["title"]
    if ks is not None and ts is not None:
        out["knn+title"] = top50(ks + 0.3 * ts / (ts.max() + 1e-12) + 1e-4 * pop_score, seeds)
    else:
        out["knn+title"] = out["knn"]
    for m, top in out.items():
        results[m][name].append(metrics(top, hidden))
print("scored %d val playlists in %.0fs" % (len(cases), time.time() - tk))

def hm(a, b): return 2 * a * b / (a + b) if a + b else 0.0
print("\n%-10s %-13s %6s %8s %8s %8s" % ("model", "scenario", "n", "ndcg@50", "rec@50", "score"))
for m in ("pop", "title", "knn", "knn+title"):
    allv = []
    for name, *_ in SCEN:
        v = np.array(results[m][name]); allv.extend(results[m][name])
        print("%-10s %-13s %6d %8.4f %8.4f %8.4f" % (m, name, len(v), v[:, 0].mean(), v[:, 1].mean(), hm(v[:, 0].mean(), v[:, 1].mean())))
    a = np.array(allv)
    print("%-10s %-13s %6d %8.4f %8.4f %8.4f  <== overall (official harmonic)" % (m, "ALL", len(a), a[:, 0].mean(), a[:, 1].mean(), hm(a[:, 0].mean(), a[:, 1].mean())))

# ceiling diagnostics
hid = [h for _, _, h, _ in cases]
seen = np.mean([np.mean(df[h] > 0) for h in hid])
print("\nhidden tracks present in train part of this shard: %.3f (upper bound on recall with 1 shard)" % seen)
for topn in (3000, 30000, 100000, 300000):
    s = set(pop_order[:topn].tolist())
    print("  hidden tracks inside top-%d popular: %.3f" % (topn, np.mean([np.mean([x in s for x in h]) for h in hid])))
print("mean hidden size: %.1f ; ideal recall@50 cap: %.3f" % (np.mean([len(h) for h in hid]), np.mean([min(1, 50 / len(h)) for h in hid])))
print("total %.0fs" % (time.time() - t0))
