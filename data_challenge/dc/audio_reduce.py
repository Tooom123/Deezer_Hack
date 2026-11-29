"""Laptop: reduce the audio embeddings (1,024-d int8, 6.2 GB, too big for the venue's uplink) to what the machines need.

Only the tracks present in the candidate rows / visible tracks (data/need_tids.npy, computed on the machines), reduced by
a PCA (uncentred: the principal axes of the unit-normalised vectors, so that the cosine is what is preserved) to D
dimensions and re-quantised to int8; the organiser's quantisation scale of each track is kept as is.

  python -m dc.audio_reduce fit      PCA on the first FIT_FILES files + check: correlation between the cosine in 1,024-d
                                     and in 128-d / 256-d over (candidate, last visible track) pairs of the local dev
                                     set; writes data/audio_small/pca.npz and the chosen dimension (dims.txt)
  python -m dc.audio_reduce project  -> data/audio_small/{audio_tid.npy int32 [m], audio_pca.npy int8 [m, D],
                                        audio_scale.npy float32 [m]}
"""
import glob
import os
import sys

import numpy as np
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq

from dc.common import CACHE, DATA, FEATS, Queries, log

SRC = sorted(glob.glob(str(DATA / "embeddings-audio" / "*.parquet")))
OUT = DATA / "audio_small"
FIT_FILES = int(os.environ.get("FIT_FILES", 3))
FIXED = "S36"                                              # song ids are 36-character UUID strings


def fixed(arr):
    """A pyarrow string array of 36-character ids as a numpy S36 view (no Python objects)."""
    arr = arr.combine_chunks() if isinstance(arr, pa.ChunkedArray) else arr
    off = np.frombuffer(arr.buffers()[1], np.int32, count=len(arr) + 1, offset=arr.offset * 4)
    assert off[-1] - off[0] == 36 * len(arr), "song ids are not all 36 characters long"
    return np.frombuffer(arr.buffers()[2], FIXED, count=len(arr), offset=int(off[0]))


def lookup():
    t = pq.read_table(CACHE / "tracks_dict.parquet", columns=["tid", "song_id"]).sort_by("tid")
    ids = fixed(t["song_id"])
    order = np.argsort(ids, kind="stable")
    return ids[order], order.astype(np.int32), len(ids)


def batches(files, sid, order, keep_mask):
    """Yield (tids, int8 [n, 1024], scales) of the rows whose track is wanted and has a vector."""
    for f in files:
        pf = pq.ParquetFile(f)
        for g in range(pf.metadata.num_row_groups):
            t = pf.read_row_group(g, columns=["song_id", "audio_embedding", "audio_embedding_scale"])
            emb = t["audio_embedding"].combine_chunks()
            ln = pc.fill_null(pc.list_value_length(emb), 0).to_numpy(zero_copy_only=False)
            ids = fixed(t["song_id"])
            pos = np.clip(np.searchsorted(sid, ids), 0, len(sid) - 1)
            tid = np.where(sid[pos] == ids, order[pos], -1)
            keep = (ln == 1024) & (tid >= 0)
            keep[keep] = keep_mask[tid[keep]]
            if not keep.any():
                continue
            vals = emb.filter(pa.array(keep)).flatten().to_numpy(zero_copy_only=False).astype(np.int8).reshape(-1, 1024)
            scale = pc.fill_null(t["audio_embedding_scale"], 0).to_numpy(zero_copy_only=False)[keep].astype(np.float32)
            yield tid[keep], vals, scale
        log(f"   {f.split('-')[-1]} read")


def unit(v):
    v = v.astype(np.float32)
    return v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9)


def quant(z):
    """int8 codes of each reduced vector (its own largest |coordinate| -> 127): direction kept, like the source."""
    return np.rint(z / np.maximum(np.abs(z).max(1, keepdims=True), 1e-9) * 127).astype(np.int8)


def fit():
    OUT.mkdir(exist_ok=True)
    sid, order, n_items = lookup()
    need = np.zeros(n_items, bool)
    need[np.load(DATA / "need_tids.npy")] = True
    q = Queries("dev")
    k = np.load(FEATS / "v8" / "dev.keys.npz")
    dmask = np.zeros(n_items, bool)                              # tracks of the local dev rows: kept in full for the check
    dmask[k["tid"]] = True
    dmask[q.seed_tid[(q.seed_tid >= 0) & (q.seed_tid < n_items)]] = True
    G = np.zeros((1024, 1024), np.float64)
    n = 0
    store_t, store_v = [], []
    for tid, vals, _ in batches(SRC[:FIT_FILES], sid, order, need | dmask):
        for j in range(0, len(vals), 50_000):
            u = unit(vals[j:j + 50_000])
            G += u.T.astype(np.float64) @ u
            n += len(u)
        m = dmask[tid]
        store_t.append(tid[m]); store_v.append(vals[m])
    w, V = np.linalg.eigh(G / n)
    w, V = w[::-1], V[:, ::-1]
    cum = np.cumsum(w) / w.sum()
    log(f"PCA (uncentred) on {n:,} vectors of {FIT_FILES} files: share of the energy kept at 64 / 128 / 256 / 512 dims: "
        f"{cum[63]:.3f} / {cum[127]:.3f} / {cum[255]:.3f} / {cum[511]:.3f}")
    st, sv = np.concatenate(store_t), np.concatenate(store_v)
    row = np.full(n_items, -1, np.int64)
    row[st] = np.arange(len(st))
    rng = np.random.default_rng(7)
    A, B = [], []
    for i in range(q.n):
        s = q.seeds(i)
        if len(s) == 0 or row[s[-1]] < 0:
            continue
        c = row[k["tid"][k["ptr"][i]:k["ptr"][i + 1]]]
        c = c[c >= 0]
        if len(c) == 0:
            continue
        c = rng.choice(c, min(20, len(c)), replace=False)
        A.append(c); B.append(np.full(len(c), row[s[-1]]))
    A, B = np.concatenate(A), np.concatenate(B)
    ua, ub = unit(sv[A]), unit(sv[B])
    c0 = (ua * ub).sum(1)
    log(f"check on {len(A):,} (candidate, last visible track) pairs of dev: cosine in 1,024-d mean {c0.mean():.3f}, sd {c0.std():.3f}")
    res = {}
    for d in (64, 128, 256):
        W = V[:, :d].astype(np.float32)
        za, zb = unit(quant(ua @ W)), unit(quant(ub @ W))
        cd = (za * zb).sum(1)
        ra, rb = np.argsort(np.argsort(c0)), np.argsort(np.argsort(cd))
        res[d] = float(np.corrcoef(c0, cd)[0, 1])
        log(f"   {d:3d} dims (int8): Pearson {res[d]:.4f}, Spearman {np.corrcoef(ra, rb)[0, 1]:.4f}, mean absolute gap {np.abs(c0 - cd).mean():.4f}")
    d = 128 if res[128] >= 0.93 else 256
    log(f"chosen dimension: {d} (rule: 128 unless its Pearson correlation is clearly below 0.95)")
    np.savez(OUT / "pca.npz", V=V[:, :256].astype(np.float32), w=w[:256])
    (OUT / "dims.txt").write_text(str(d))


def project():
    d = int((OUT / "dims.txt").read_text())
    W = np.load(OUT / "pca.npz")["V"][:, :d]
    sid, order, n_items = lookup()
    need = np.zeros(n_items, bool)
    need[np.load(DATA / "need_tids.npy")] = True
    T, Z, S = [], [], []
    for tid, vals, scale in batches(SRC, sid, order, need):
        T.append(tid.astype(np.int32)); S.append(scale)
        Z.append(np.concatenate([quant(unit(vals[j:j + 50_000]) @ W) for j in range(0, len(vals), 50_000)]))
    T, Z, S = np.concatenate(T), np.concatenate(Z), np.concatenate(S)
    np.save(OUT / "audio_tid.npy", T); np.save(OUT / "audio_pca.npy", Z); np.save(OUT / "audio_scale.npy", S)
    log(f"written: {len(T):,} tracks with audio of {int(need.sum()):,} needed ({len(T) / need.sum():.1%}), {d} dims, "
        f"{Z.nbytes / 1e6:.0f} MB; scale percentiles 1/50/99: {np.percentile(S, [1, 50, 99]).round(5).tolist()}")


if __name__ == "__main__":
    {"fit": fit, "project": project}[sys.argv[1]]()
