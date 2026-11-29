"""Audio features on the v8 rows (block `au`, appended by dc.feats9 with V9_RAW="... au").

Input: data/audio_small/ (built on the laptop by dc.audio_reduce): audio_tid.npy (tracks that have an audio vector),
audio_pca_a.npy [+ audio_pca_b.npy] (PCA of the unit-normalised 1,024-d audio embedding, int8, 64 [+64] dimensions;
the cosine in 64 d correlates at 0.9999 with the cosine in 1,024 d), audio_scale.npy (the organiser's quantisation
scale of each track = largest |coordinate| of the original vector / 127: an amplitude).
  au_cos_last, au_cos_centroid, au_cos_max, au_cos_top3, au_cos_min   cosine of the candidate with the last visible
                                    track / the centroid / the best / the mean of the 3 best / the worst visible track
  au_ccos_last, au_ccos_centroid    the same two after removing the mean audio vector (raw cosines average 0.93)
  au_scale, au_scale_rel            the candidate's scale; its ratio to the mean scale of the visible tracks
  au_seed_coh                       mean cosine of the visible tracks with their centroid (query level)
NaN when the candidate, or every visible track, has no audio vector.

  python -m dc.audio_feats [sets...]     env: DC_PROCS, NN_VER (v8)    -> data/extra/au/<set>.npy
"""
import multiprocessing as mp
import os
import sys

import numpy as np

from dc.common import DATA, FEATS, Queries, log

NEW = ["au_cos_last", "au_cos_centroid", "au_cos_max", "au_cos_top3", "au_cos_min", "au_ccos_last", "au_ccos_centroid",
       "au_scale", "au_scale_rel", "au_seed_coh"]
VER = os.environ.get("NN_VER", "v8")
G = {}


def load():
    d = DATA / "audio_small"
    tid = np.load(d / "audio_tid.npy")
    Z = np.load(d / "audio_pca_a.npy")
    if (d / "audio_pca_b.npy").exists() and os.environ.get("AU_FULL", "1") == "1":
        try:
            Zb = np.load(d / "audio_pca_b.npy")
            if len(Zb) == len(Z):
                Z = np.concatenate([Z, Zb], 1)
        except Exception:
            pass
    scale = np.load(d / "audio_scale.npy")
    U = Z.astype(np.float32)
    U /= np.maximum(np.linalg.norm(U, axis=1, keepdims=True), 1e-9)
    mean = U.mean(0)
    C = U - mean
    C /= np.maximum(np.linalg.norm(C, axis=1, keepdims=True), 1e-9)
    row = np.full(int(max(tid.max() + 1, 8_400_000)), -1, np.int32)
    row[tid] = np.arange(len(tid), dtype=np.int32)
    G.update(U=U, C=C, scale=scale, row=row)
    log(f"[au] {len(tid):,} tracks with audio, {U.shape[1]} dimensions")


def chunk(lo_hi):
    q, ptr, tid, U, C, scale, row = G["q"], G["ptr"], G["tid"], G["U"], G["C"], G["scale"], G["row"]
    lo, hi = lo_hi
    out = np.full((ptr[hi] - ptr[lo], len(NEW)), np.nan, np.float32)
    for i in range(lo, hi):
        a, e = ptr[i], ptr[i + 1]
        s = q.seeds(i)
        if a == e or len(s) == 0:
            continue
        s = s[(s >= 0) & (s < len(row))]
        rs_all = row[s]
        rs = rs_all[rs_all >= 0]
        o = out[a - ptr[lo]:e - ptr[lo]]
        rc = row[np.clip(tid[a:e], 0, len(row) - 1)]
        has = np.where(rc >= 0)[0]
        if len(has):
            o[has, 7] = scale[rc[has]]
        if len(rs) == 0 or len(has) == 0:
            continue
        S, Cc = U[rs], U[rc[has]]
        M = Cc @ S.T
        cen = S.mean(0)
        cen /= max(float(np.linalg.norm(cen)), 1e-9)
        o[has, 1] = Cc @ cen
        o[has, 2] = M.max(1)
        o[has, 4] = M.min(1)
        k = min(3, M.shape[1])
        o[has, 3] = np.sort(M, axis=1)[:, -k:].mean(1)
        ccen = C[rs].mean(0)
        ccen /= max(float(np.linalg.norm(ccen)), 1e-9)
        o[has, 6] = C[rc[has]] @ ccen
        if len(rs_all) and rs_all[-1] >= 0:                      # the last visible track itself has audio
            o[has, 0] = M[:, -1]
            o[has, 5] = C[rc[has]] @ C[rs_all[-1]]
        o[has, 8] = scale[rc[has]] / max(float(scale[rs].mean()), 1e-9)
        o[:, 9] = float((S @ cen).mean())
    return out


def build(set_name):
    k = np.load(FEATS / VER / f"{set_name}.keys.npz")
    G.update(q=Queries(set_name), ptr=k["ptr"], tid=k["tid"])
    nq = len(k["ptr"]) - 1
    step = 200
    with mp.get_context("fork").Pool(int(os.environ.get("DC_PROCS", 5))) as pool:
        parts = pool.map(chunk, [(i, min(i + step, nq)) for i in range(0, nq, step)], chunksize=2)
    E = np.concatenate(parts)
    d = DATA / "extra" / "au"
    d.mkdir(parents=True, exist_ok=True)
    np.save(d / f"{set_name}.npy", E)
    msg = f"[au] {set_name}: {nq:,} queries, {len(E):,} rows, {np.isnan(E[:, 1]).mean():.3f} without audio cosine"
    if "label" in k.files and k["label"].any():
        y = k["label"]
        msg += " · mean on hidden / other rows: " + ", ".join(f"{n} {np.nanmean(E[y == 1, j]):.4g}/{np.nanmean(E[y == 0, j]):.4g}" for j, n in enumerate(NEW))
    log(msg)


if __name__ == "__main__":
    load()
    for s in sys.argv[1:]:
        build(s)
