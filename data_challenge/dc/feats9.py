"""Re-ranker features v9 = v8 + extra scorers (dc.nn_prefix, dc.ease, ...) read from data/nn/<name>/<set>.npy.

For every scorer: its score, its rank inside the query and the gap to the query's best (always), and optionally the
score rescaled to [0, 1] inside the query (`rel`) and its z-score inside the query (`z`). Optionally the z-score inside
the query of existing generator-score columns of v8 (knn_score, pf_score, ...).

  python -m dc.feats9 [sets...]     env: NN_NAMES (nnp1), V9_DST (v9), V9_COLS ("score rank gap" [+ "rel z"]),
                                         V9_ZOF (v8 columns to z-score, none by default)
The same environment must be set for dc.rerank --ver <V9_DST> (the feature list is derived from it).
"""
import os
import sys

import numpy as np

from dc.common import DATA, FEATS, log
from dc.feats8 import FEATURES as F8

NAMES = os.environ.get("NN_NAMES", "nnp1").split()
DST = os.environ.get("V9_DST", "v9")                         # v9<suffix> for other sets of extra scorers (same NN_NAMES at training)
COLS = os.environ.get("V9_COLS", "score rank gap").split()
ZOF = os.environ.get("V9_ZOF", "").split()
RAW = os.environ.get("V9_RAW", "").split()                   # ready-made column blocks: data/extra/<block>/<set>.npy
RAW_NAMES = {}
if "px" in RAW:
    from dc.pairx import NEW as _PX
    RAW_NAMES["px"] = _PX
for _b in RAW:
    if _b.startswith("st"):                                    # second-pass list-context blocks (dc.stack_feats), any name st*
        from dc.stack_feats import NEW as _ST
        RAW_NAMES[_b] = [c.replace("st_", _b + "_", 1) for c in _ST]
if "au" in RAW:
    from dc.audio_feats import NEW as _AU
    RAW_NAMES["au"] = _AU
for _b in RAW:
    if _b.startswith("prf"):                                   # feedback blocks (dc.stack_prf), one per first pass: prf, prfb, ...
        from dc.stack_prf import NEW as _PRF
        RAW_NAMES[_b] = [c.replace("pf2_", "pf2" + _b[3:] + "_", 1) for c in _PRF]
if "tk" in RAW:
    from dc.title_tok import NEW as _TK
    RAW_NAMES["tk"] = _TK
if "px2" in RAW:
    from dc.pairx2 import NEW as _PX2
    RAW_NAMES["px2"] = _PX2
FEATURES = F8 + [f"{n}_{c}" for n in NAMES for c in COLS] + [f"{c}_z" for c in ZOF] + [c for b in RAW for c in RAW_NAMES[b]]


def zscore(s, r, nq):
    ok = ~np.isnan(s)
    n = np.bincount(r[ok], minlength=nq)
    mean = np.bincount(r[ok], weights=s[ok], minlength=nq) / np.maximum(n, 1)
    var = np.bincount(r[ok], weights=(s[ok] - mean[r[ok]]) ** 2, minlength=nq) / np.maximum(n, 1)
    return ((s - mean[r]) / np.sqrt(var[r] + 1e-12)).astype(np.float32)


def columns(s, ptr):
    nq = len(ptr) - 1
    r = np.repeat(np.arange(nq), np.diff(ptr))
    s = s.astype(np.float64)
    v = np.nan_to_num(s, nan=-np.inf)
    o = np.lexsort((-v, r))
    rank = np.empty(len(s), np.float32)
    rank[o] = np.arange(len(s)) - ptr[r[o]]
    best = np.full(nq, -np.inf)
    np.maximum.at(best, r, v)
    rank[np.isnan(s)] = np.nan
    out = {"score": s.astype(np.float32), "rank": rank, "gap": (best[r] - s).astype(np.float32)}
    if "rel" in COLS:
        worst = np.full(nq, np.inf)
        np.minimum.at(worst, r, np.nan_to_num(s, nan=np.inf))
        out["rel"] = ((s - worst[r]) / np.maximum(best[r] - worst[r], 1e-12)).astype(np.float32)
    if "z" in COLS:
        out["z"] = zscore(s, r, nq)
    return [out[c] for c in COLS]


def build(set_name):
    X8 = np.load(FEATS / "v8" / f"{set_name}.X.npy", mmap_mode="r")
    k = dict(np.load(FEATS / "v8" / f"{set_name}.keys.npz"))
    new = []
    for n in NAMES:
        s = np.load(DATA / "nn" / n / f"{set_name}.npy")
        assert len(s) == len(k["tid"]), f"{n}/{set_name}: {len(s)} scores for {len(k['tid'])} rows"
        new += columns(s, k["ptr"])
    r = np.repeat(np.arange(len(k["ptr"]) - 1), np.diff(k["ptr"]))
    for c in ZOF:
        j = F8.index(c)
        col = np.concatenate([np.asarray(X8[i:i + 4_000_000, j], np.float64) for i in range(0, len(X8), 4_000_000)])
        new.append(zscore(col, r, len(k["ptr"]) - 1))
    E = np.stack(new, 1) if new else np.zeros((len(k["tid"]), 0), np.float32)
    for b in RAW:
        Z = np.load(DATA / "extra" / b / f"{set_name}.npy")
        assert Z.shape == (len(k["tid"]), len(RAW_NAMES[b])), f"{b}/{set_name}: {Z.shape}"
        E = np.concatenate([E, Z], 1)
    d = FEATS / DST
    d.mkdir(parents=True, exist_ok=True)
    R, n8 = X8.shape
    out = np.lib.format.open_memmap(d / f"{set_name}.X.npy", mode="w+", dtype=np.float32, shape=(R, len(FEATURES)))
    for j in range(0, R, 2_000_000):
        out[j:j + 2_000_000, :n8] = X8[j:j + 2_000_000]
        out[j:j + 2_000_000, n8:] = E[j:j + 2_000_000]
    out.flush()
    np.savez(d / f"{set_name}.keys.npz", **k)
    log(f"[{DST}] {set_name}: {len(k['ptr']) - 1:,} queries, {R:,} rows, {len(FEATURES)} features ({' '.join(NAMES)})")


if __name__ == "__main__":
    for s in sys.argv[1:]:
        build(s)
