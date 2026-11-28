"""First-look EDA on one verified train shard + the test input. Prints aggregates only."""
import sys
from collections import Counter
import numpy as np
import pyarrow.parquet as pq

train_path, test_path = sys.argv[1], sys.argv[2]
pf = pq.ParquetFile(train_path)
print("TRAIN schema:", pf.schema_arrow)
print("rows:", pf.metadata.num_rows, "row groups:", pf.metadata.num_row_groups)
t = pf.read()
cols = t.column_names
rows0 = t.slice(0, 3).to_pylist()
for r in rows0:
    print("  sample:", {k: (v[:3] if isinstance(v, list) else v) for k, v in r.items()})

tracks = t["tracks"].to_pylist()
lens = np.array([len(x or []) for x in tracks])
uniq = np.array([len(set(x or [])) for x in tracks])
print("\nplaylist length: n=%d mean=%.1f median=%d p10=%d p25=%d p75=%d p90=%d p99=%d min=%d max=%d" % (
    len(lens), lens.mean(), np.median(lens), *np.percentile(lens, [10, 25, 75, 90, 99]).astype(int), lens.min(), lens.max()))
print("playlists with duplicate tracks: %.2f%%  mean dup share: %.3f" % (100 * (uniq < lens).mean(), 1 - uniq.sum() / lens.sum()))
for thr in (1, 2, 5, 6, 10, 11, 25, 26, 50, 60, 100):
    print("  share len>=%d: %.3f" % (thr, (lens >= thr).mean()))

# hidden-size implications for the metric: hidden = len - seeds (first-N scenarios)
for seeds in (0, 1, 5, 10, 25):
    h = uniq[uniq > seeds] - seeds
    print("  seeds=%d: eligible=%.3f hidden mean=%.1f median=%d  max achievable recall@50 (mean of min(1,50/h))=%.3f" % (
        seeds, (uniq > seeds).mean(), h.mean(), np.median(h), np.minimum(1, 50 / h).mean()))

cnt = Counter()
for x in tracks:
    cnt.update(set(x or []))
freq = np.array(sorted(cnt.values(), reverse=True))
print("\nunique tracks in shard: %d ; total interactions: %d" % (len(freq), freq.sum()))
for k in (1000, 3000, 10000, 30000, 100000, 300000, 1000000):
    if k <= len(freq):
        print("  top-%d tracks cover %.3f of interactions" % (k, freq[:k].sum() / freq.sum()))
print("  tracks seen once: %.3f of tracks, %.3f of interactions" % ((freq == 1).mean(), (freq == 1).sum() / freq.sum()))

title_col = next((c for c in cols if "title" in c or "name" in c), None)
print("\ntitle column:", title_col, "| other columns:", [c for c in cols if c not in ("tracks", "playlist_id", title_col)])
titles = t[title_col].to_pylist() if title_col else []
has = [bool((x or "").strip()) for x in titles]
print("train playlists with title: %.3f" % (np.mean(has) if has else 0))
tc = Counter((x or "").strip() for x in titles if (x or "").strip())
print("distinct train titles: %d ; top: %s" % (len(tc), tc.most_common(30)))
print("titles lowercase already: %.3f" % np.mean([x == x.lower() for x in tc]))
print("title length chars median: %d ; words median: %d" % (np.median([len(x) for x in tc.elements()]), np.median([len(x.split()) for x in tc.elements()])))

tt = pq.read_table(test_path).to_pylist()
test_titles = [(r["title"] or "").strip() for r in tt if (r["title"] or "").strip()]
print("\nTEST titles: %d ; exact match in this train shard (1/8 of train): %.3f ; lowercase-match: %.3f" % (
    len(test_titles), np.mean([x in tc for x in test_titles]), np.mean([x.lower() in {k.lower() for k in tc} for x in test_titles])))
only = [(r["title"] or "").strip() for r in tt if not r["tracks"]]
print("title-only test playlists exact-matching a train title: %.3f" % np.mean([x in tc for x in only]))
seeds = [s for r in tt for s in r["tracks"]]
print("TEST seed tracks: %d (distinct %d) ; present in this shard: %.3f" % (len(seeds), len(set(seeds)), np.mean([s in cnt for s in seeds])))
per = [np.mean([s in cnt for s in r["tracks"]]) for r in tt if r["tracks"]]
print("test playlists with ALL seeds unseen in shard: %.3f" % np.mean([p == 0 for p in per]))
fr = np.array([cnt.get(s, 0) for s in seeds])
print("seed frequency in shard: median=%d p25=%d p75=%d" % (np.median(fr), *np.percentile(fr, [25, 75]).astype(int)))

# test playlist ids present in train? (leak check)
if "playlist_id" in cols:
    ids = set(t["playlist_id"].to_pylist())
    print("test playlist_ids found in train shard:", sum(r["playlist_id"] in ids for r in tt))

# order signal: do consecutive tracks share an artist-like locality? proxy = adjacency repeat co-occurrence
# measure: P(next track | current) concentration vs random pair within playlist
rng = np.random.default_rng(0)
adj = Counter(); rnd = Counter()
for x in tracks[:40000]:
    if x and len(x) >= 6:
        for a, b in zip(x[:-1], x[1:]):
            adj[(a, b)] += 1
        idx = rng.permutation(len(x))
        for a, b in zip(idx[:-1], idx[1:]):
            rnd[(x[a], x[b])] += 1
print("\norder signal (40k playlists): repeated adjacent ordered pairs share=%.3f vs random-pair baseline=%.3f" % (
    np.mean([v > 1 for v in adj.values()]), np.mean([v > 1 for v in rnd.values()])))
