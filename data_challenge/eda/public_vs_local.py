"""Which validation sampling reproduces the public NDCG/Recall balance?

The public score of the first submission was NDCG@50 0.209 / Recall@50 0.147 while the local split gave
0.203 / 0.158: recall lower and NDCG higher, which is what longer hidden lists produce. This script
re-weights the per-playlist validation results (dumped by knn_full.py) under several hypotheses about how
test playlists were drawn, always keeping the public scenario mix.

Run from the repo root:  uv run --with numpy python data_challenge/eda/public_vs_local.py data/cache/val_k1000.npz
"""
import sys
import numpy as np

d = np.load(sys.argv[1])
scen, ns, nh, ndcg, rec = d["scen"], d["n_seeds"], d["n_hidden"], d["ndcg"], d["rec"]
total = ns + nh
MIX = {"title_only": 702, "title+1": 682, "5_notitle": 710, "10_notitle": 722, "title+10": 3500, "title+25rand": 684}
PUBLIC = (0.209, 0.147)

def hm(a, b):
    return 2 * a * b / (a + b) if a + b else 0.0

def combine(mask=None, weights=None):
    n_tot, a_tot, r_tot = 0, 0.0, 0.0
    for name, share in MIX.items():
        m = scen == name
        if mask is not None:
            m &= mask
        if m.sum() < 30:
            return None
        w = np.ones(m.sum()) if weights is None else weights[m]
        a_tot += share * np.average(ndcg[m], weights=w)
        r_tot += share * np.average(rec[m], weights=w)
        n_tot += share
    return a_tot / n_tot, r_tot / n_tot

print(f"validation playlists: {len(scen)} ; hidden size median {np.median(nh):.0f}, mean {nh.mean():.1f}")
print(f"{'hypothesis':38s} {'ndcg':>7s} {'recall':>7s} {'score':>7s} {'ndcg/rec':>9s}")
print(f"{'PUBLIC leaderboard (first submission)':38s} {PUBLIC[0]:7.3f} {PUBLIC[1]:7.3f} {hm(*PUBLIC):7.3f} {PUBLIC[0] / PUBLIC[1]:9.2f}")
rows = [("uniform over long-enough playlists", None, None)]
for L in (20, 30, 40, 50, 60, 80, 100):
    rows.append((f"total length >= {L}", total >= L, None))
for H in (10, 20, 30, 50):
    rows.append((f"hidden tracks >= {H}", nh >= H, None))
rows.append(("drawn proportionally to length", None, total.astype(float)))
for label, mask, weights in rows:
    r = combine(mask, weights)
    if r is None:
        print(f"{label:38s}  (too few playlists)")
        continue
    print(f"{label:38s} {r[0]:7.3f} {r[1]:7.3f} {hm(*r):7.3f} {r[0] / r[1]:9.2f}")
print("\nper scenario (uniform):")
for name in MIX:
    m = scen == name
    print(f"  {name:13s} n={m.sum():5d} ndcg={ndcg[m].mean():.3f} rec={rec[m].mean():.3f} hidden_median={np.median(nh[m]):.0f}")
