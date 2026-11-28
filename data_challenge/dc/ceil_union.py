"""Does a generator add candidates that the neighbourhood does not already have? Real ceiling of a quota union
(recall@50 of a perfect re-ranker over the union) against the reference generator cut AT THE SAME SIZE, query by
query: the gap is what the extra generators really bring (a bigger list always has a higher ceiling).

  python -m dc.ceil_union knn_ref:400 ease_l3000:150 [prefix:100 ...] [--ref knn_ref] [--set dev]
"""
import argparse

import numpy as np

from dc.common import KEY, SCEN_NAMES, Queries, load_cands, load_hidden

ap = argparse.ArgumentParser()
ap.add_argument("gens", nargs="+", help="gen:quota")
ap.add_argument("--ref", default="knn_ref")
ap.add_argument("--set", default="dev")
a = ap.parse_args()
q = Queries(a.set)
hptr, htid = load_hidden(q)
nh = np.diff(hptr)
hkey = np.repeat(np.arange(q.n), nh) * KEY + htid


def ceil_of(keys):
    good = keys[np.isin(keys, hkey)]
    return np.minimum(np.bincount(good // KEY, minlength=q.n), 50) / np.maximum(nh, 1)


keys = []
for g in a.gens:
    name, n = g.split(":")
    ptr, tid, _ = load_cands(name, q, n=int(n))
    keys.append(np.repeat(np.arange(q.n), np.diff(ptr)).astype(np.int64) * KEY + tid)
u = np.unique(np.concatenate(keys))
size = np.bincount(u // KEY, minlength=q.n)
ptr, tid, _ = load_cands(a.ref, q)
r = np.repeat(np.arange(q.n), np.diff(ptr))
pos = np.arange(len(tid)) - ptr[r]
ref_same = (r.astype(np.int64) * KEY + tid)[pos < size[r]]
cu, cr = ceil_of(u), ceil_of(ref_same)
print(f"\n[{a.set}] union {' + '.join(a.gens)}  vs  `{a.ref}` cut at the same size")
print(f"  {'scenario':13s} {'n':>6s} {'size':>6s} {'union':>7s} {'ref':>7s} {'gain':>8s}")
for i, name in enumerate(SCEN_NAMES + ["ALL"]):
    m = (q.scen == i) if name != "ALL" else np.ones(q.n, bool)
    if m.any():
        print(f"  {name:13s} {m.sum():6d} {size[m].mean():6.0f} {cu[m].mean():7.4f} {cr[m].mean():7.4f} {cu[m].mean() - cr[m].mean():+8.4f}")
