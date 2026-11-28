"""Quick check of dc.feats5 on the first 300 dev queries: timing, missing rates, positive vs negative means."""
import time

import numpy as np

from dc.common import FEATS, Base, Queries
from dc.feats import meta
from dc import feats5

k = dict(np.load(FEATS / "v4" / "dev.keys.npz"))
q = Queries("dev")
base = Base("val")
m = meta()
feats5.G.update(q=q, ptr=k["ptr"], tid=k["tid"], base=base, inv=base.inv(), cf=m["cf"], cf_norm=m["cf_norm"])
t = time.time()
E = feats5.chunk((0, 300))
print(f"{(time.time() - t) / 300 * 1000:.1f} ms per query")
y = k["label"][:len(E)]
for j, n in enumerate(feats5.NEW):
    c = E[:, j]; ok = ~np.isnan(c)
    print(f"{n:15s} nan {1 - ok.mean():.2f}  pos {c[ok & (y == 1)].mean():9.4f}  neg {c[ok & (y == 0)].mean():9.4f}")
