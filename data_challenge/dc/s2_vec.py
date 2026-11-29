"""S2: per-tid item vectors of the explorer's contrastive playlist encoder (cknn2), for the net's candidate and visible
tokens. vector(tid) = emb.weight[row[tid]] + proj.weight @ (cf codes / cf norm) + proj.bias  (row 0 = rare track).

  python -m dc.s2_vec <model.pt> <out name>   ->  data/s2/vec_<out name>.npy  float16 [n_tids, D], unit norm
"""
import sys

import numpy as np
import torch

from dc.common import DATA, log

src, name = sys.argv[1], sys.argv[2]
ck = torch.load(src, map_location="cpu", weights_only=False)
st, row = ck["state"], np.asarray(ck["row"])
dev = "cuda:0"
E = st["emb.weight"].float().to(dev)
Wp = st["proj.weight"].float().to(dev)
bp = st["proj.bias"].float().to(dev)
cf = np.load(DATA / "meta" / "cf.npy", mmap_mode="r")
cfn = np.load(DATA / "meta" / "cf_norm.npy").astype(np.float32)
n = len(cfn)
assert len(row) == n, (len(row), n)
out = np.lib.format.open_memmap(DATA / "s2" / f"vec_{name}.npy", mode="w+", dtype=np.float16, shape=(n, E.shape[1]))
row_t = torch.from_numpy(row.astype(np.int64))
for a in range(0, n, 1_000_000):
    b = min(a + 1_000_000, n)
    c = torch.from_numpy(np.asarray(cf[a:b]).astype(np.float32)).to(dev)
    nr = torch.from_numpy(cfn[a:b]).to(dev)
    c = c / nr.clamp_min(1e-6)[:, None] * (nr > 0)[:, None]
    v = E[row_t[a:b].to(dev)] + c @ Wp.T + bp
    v = v / v.norm(dim=1, keepdim=True).clamp_min(1e-6)
    out[a:b] = v.half().cpu().numpy()
out.flush()
log(f"[s2_vec] {name}: {n:,} x {E.shape[1]} vectors written ({(row > 0).mean():.1%} with an id embedding)")
