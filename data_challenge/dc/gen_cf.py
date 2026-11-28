"""Generator: nearest neighbours in the collaborative embedding space (FAISS, cosine).

Index = the tracks of the base that have a vector and at least `minfreq` occurrences in the base (optionally only the
`topn` most frequent of them), L2-normalised, IndexIVFScalarQuantizer (inner product; quant = sq8 | sq6 | sq4).
Built once per base in a child process (so that no OpenMP pool exists in the parent before the workers fork) and cached:
    data/base_cache_devin/<mode>/cf_<quant>_f<minfreq>_n<nlist>[_top<topn>].faiss  +  ..._tids.npy  (index row -> tid)
Size = vectors x (bytes per code + 8). Default: the 1,000,000 most frequent tracks with a vector -> sq8 0.14 GB
(dev, 2,000 queries: 300,000 and 1,000,000 tracks give the same ceiling in union with knn_ref, so rare tracks add little).
Everything with freq >= 2 (--set topn=0 --set nlist=4096): 2.91 M tracks in base `full` -> 0.40 GB, not measured;
all 4.90 M tracks with a vector (--set minfreq=1 --set topn=0) -> sq8 0.67 GB, over the 0.6 GB budget; sq6 0.51 GB.
It is read before the fork, so the workers share it read-only; FAISS runs single-threaded inside the workers.

Queries of one playlist (visible tracks without a vector are skipped):
    the centroid of the normalised vectors of its visible tracks                     weight wc
    its last `L` visible tracks one by one, the k-th from the end                    weight wl / (1+k)^pr
    (`title+25rand`: no "last" track; L = 0 -> centroid only, `each` = 1 -> every visible track, weight wl)
Fusion of the lists (k nearest each): fuse = sum -> sum of weight * cosine, fuse = max -> max of weight * cosine.
Popularity prior: score * log2(1 + freq)^beta (default beta = 1: the pure cosine list is too full of rare tracks;
dev, 2,000 queries, top-50 score alone 0.038 -> 0.069, ceiling of knn_ref@500 + cf@500 +0.026 -> +0.031).
Grid worth a full-size sweep: beta in {0.5, 1, 2}, L in {5, 10}, fuse in {sum, max}, topn in {300000, 1000000, 0}.

  uv run python -m dc.gen_cf [sets...] [--name cf] [--procs 6] [--set L=5 --set fuse=max --set title+25rand.each=1 ...]
      -> data/cands/<name>/<set>.parquet        (DC_PROCS overrides the default number of processes)
  uv run python -m dc.gen_cf [sets...] --build-only [--set minfreq=2 --set quant=sq8 ...]
      only builds the missing indexes of the bases behind these sets (DC_FAISS_BUILD_THREADS, default 4)
  index-level settings: minfreq, topn, nlist, quant (one cache file per combination)
  DC_FAISS_THREADS=n with --procs 1: one process, n FAISS threads (the alternative to forked single-thread workers).
"""
import argparse
import multiprocessing as mp
import os
import time

import faiss
import numpy as np

from dc.common import DATA, SCEN, SCEN_NAMES, Base, log, mode_of, run_generator

META = DATA / "meta"
DIM = 128
EMPTY = (np.zeros(0, np.int32), np.zeros(0, np.float32))

INDEX_DIR = DATA / "base_cache_devin"
INDEX = dict(minfreq=2, topn=1000000, nlist=2048, quant="sq8")   # index-level settings (one cache file per combination)
QUANT = {"sq8": faiss.ScalarQuantizer.QT_8bit, "sq6": faiss.ScalarQuantizer.QT_6bit, "sq4": faiss.ScalarQuantizer.QT_4bit}
PREFIX = dict(L=5, wc=1.0, wl=0.5, pr=0.5, each=0, fuse="sum", k=1000, beta=1.0, nprobe=32)
RANDOM = dict(PREFIX, L=0)
CONFIG = {name: dict(RANDOM if rand else PREFIX) for name, _, _, rand, _ in SCEN}
CONFIG["control"] = dict(PREFIX)


def _normed(codes, norms):
    return codes.astype(np.float32) / norms[:, None]


def index_paths(mode, ix):
    tag = f"cf_{ix['quant']}_f{ix['minfreq']}_n{ix['nlist']}" + (f"_top{ix['topn']}" if ix["topn"] else "")
    return INDEX_DIR / mode / f"{tag}.faiss", INDEX_DIR / mode / f"{tag}_tids.npy"


def build_index(mode, ix):
    base = Base(mode)
    cf = np.load(META / "cf.npy", mmap_mode="r")
    norm = np.load(META / "cf_norm.npy")
    path, tid_path = index_paths(mode, ix)
    path.parent.mkdir(parents=True, exist_ok=True)
    tids = np.where((norm[:base.n_items] > 0) & (base.freq[:len(norm)] >= max(ix["minfreq"], 1)))[0].astype(np.int32)
    if ix["topn"] and len(tids) > ix["topn"]:
        tids = np.sort(tids[np.argsort(-base.freq[tids], kind="stable")[:ix["topn"]]])
    nlist = ix["nlist"]
    log(f"[cf] building the index of base `{mode}`: {len(tids):,} tracks ({ix})")
    faiss.omp_set_num_threads(int(os.environ.get("DC_FAISS_BUILD_THREADS", "4")))
    rng = np.random.default_rng(0)
    sample = np.sort(rng.choice(tids, min(len(tids), 64 * nlist), replace=False))
    index = faiss.IndexIVFScalarQuantizer(faiss.IndexFlatIP(DIM), DIM, nlist, QUANT[ix["quant"]], faiss.METRIC_INNER_PRODUCT)
    index.cp.spherical = True
    index.train(_normed(cf[sample], norm[sample]))
    log("[cf] index trained")
    step = 200_000
    for i in range(0, len(tids), step):
        t = tids[i:i + step]
        index.add(_normed(cf[t], norm[t]))
    tmp = path.with_suffix(".tmp")
    faiss.write_index(index, str(tmp))
    np.save(tid_path, tids)
    tmp.rename(path)
    log(f"[cf] index written: {path}, {path.stat().st_size / 2**20:.0f} MB")


def ensure_index(mode, ix):
    path, tid_path = index_paths(mode, ix)
    if not (path.exists() and tid_path.exists()):
        p = mp.get_context("fork").Process(target=build_index, args=(mode, ix))
        p.start()
        p.join()
        if p.exitcode:
            raise SystemExit(f"[cf] index build failed (exit code {p.exitcode})")
    return path, tid_path


def make_worker_for(config, ix):
    def make_worker(base):
        cf = np.load(META / "cf.npy", mmap_mode="r")
        norm = np.load(META / "cf_norm.npy")
        n_items = min(base.n_items, len(norm))
        path, tid_path = ensure_index(base.mode, ix)
        index, tids = faiss.read_index(str(path)), np.load(tid_path)
        log(f"[cf] index of base `{base.mode}` read: {index.ntotal:,} vectors, {path.stat().st_size / 2**20:.0f} MB")
        assert index.ntotal == len(tids)
        procs = config["_procs"]
        faiss.omp_set_num_threads(int(os.environ.get("DC_FAISS_THREADS", "4")) if procs == 1 else 1)
        cfgs = {i: dict(config[name]) for i, name in enumerate(SCEN_NAMES)}
        betas = {c["beta"] for c in cfgs.values() if c["beta"]}
        popw = {b: (np.log2(1.0 + base.freq.astype(np.float64)) ** b).astype(np.float32) for b in betas}
        verbose = bool(os.environ.get("DC_VERBOSE"))

        def vectors(seeds, c):
            """Query vectors of one playlist and their weights (centroid first)."""
            s = seeds[(seeds >= 0) & (seeds < n_items)]
            has = norm[s] > 0
            if not has.any():
                return None, None
            x = _normed(cf[np.sort(s[has])], norm[np.sort(s[has])])      # sorted: one pass over the memmap
            order = np.argsort(np.argsort(s[has], kind="stable"), kind="stable")
            x = x[order]                                                 # back to playlist order
            cen = x.mean(axis=0)
            cen /= max(float(np.linalg.norm(cen)), 1e-9)
            vecs, ws = [cen[None]], [c["wc"]]
            if c["each"]:
                vecs.append(x); ws += [c["wl"]] * len(x)
            elif c["L"] > 0 and len(seeds) > 1:
                # the last L visible tracks, wherever they have a vector: k counts from the end of the playlist
                pos = np.where((seeds >= 0) & (seeds < n_items))[0][has]
                kk = len(seeds) - 1 - pos
                m = kk < c["L"]
                if m.any():
                    vecs.append(x[m]); ws += list(c["wl"] / (1.0 + kk[m]) ** c["pr"])
            return np.concatenate(vecs), np.asarray(ws, np.float32)

        def fn(chunk):
            t0 = time.time()
            res = [EMPTY] * len(chunk)
            groups = {}
            for j, (_, scen, _, seeds) in enumerate(chunk):
                if len(seeds):
                    groups.setdefault(scen, []).append(j)
            for scen, js in groups.items():
                c = cfgs[scen]
                X, W, owner = [], [], []
                for j in js:
                    x, w = vectors(np.asarray(chunk[j][3], np.int64), c)
                    if x is not None:
                        X.append(x); W.append(w); owner.append(np.full(len(w), j, np.int64))
                if not X:
                    continue
                X, W, owner = np.ascontiguousarray(np.concatenate(X)), np.concatenate(W), np.concatenate(owner)
                index.nprobe = c["nprobe"]
                D, I = index.search(X, c["k"])
                bounds = np.flatnonzero(np.diff(owner)) + 1
                for lo, hi in zip(np.concatenate([[0], bounds]), np.concatenate([bounds, [len(owner)]])):
                    d = (D[lo:hi] * W[lo:hi, None]).ravel()
                    i = I[lo:hi].ravel()
                    ok = (i >= 0) & (d > 0)
                    u, inv = np.unique(tids[i[ok]], return_inverse=True)
                    sc = np.zeros(len(u), np.float32)
                    if c["fuse"] == "max":
                        np.maximum.at(sc, inv, d[ok])
                    else:
                        np.add.at(sc, inv, d[ok])
                    if c["beta"]:
                        sc *= popw[c["beta"]][u]
                    res[owner[lo]] = (u.astype(np.int32), sc)
            if verbose:
                print(f"    pid {os.getpid()}: {len(chunk)} queries, {1000 * (time.time() - t0) / max(len(chunk), 1):.1f} ms/query",
                      flush=True)
            return res
        return fn
    return make_worker


def parse_overrides(pairs):
    """`k=v` applies to every scenario, `<scenario>.k=v` to one; minfreq and nlist are index-level."""
    config = {k: dict(v) for k, v in CONFIG.items()}
    index = dict(INDEX)
    for p in pairs:
        key, val = p.split("=", 1)
        scen, _, k = key.rpartition(".")
        if k in INDEX and not scen:
            index[k] = val if k == "quant" else int(val)
            if k == "quant" and val not in QUANT:
                raise SystemExit(f"quant is one of {sorted(QUANT)}")
            continue
        if scen and scen not in config:
            raise SystemExit(f"unknown scenario `{scen}`")
        if k not in PREFIX:
            raise SystemExit(f"unknown parameter `{k}`")
        v = val if k == "fuse" else type(PREFIX[k])(float(val))
        if k == "fuse" and v not in ("sum", "max"):
            raise SystemExit("fuse is `sum` or `max`")
        for name in ([scen] if scen else list(config)):
            config[name][k] = v
    return config, index


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("sets", nargs="*")
    ap.add_argument("--name", default="cf")
    ap.add_argument("--procs", type=int, default=int(os.environ.get("DC_PROCS", "6")))
    ap.add_argument("--set", action="append", default=[], dest="overrides")
    ap.add_argument("--build-only", action="store_true")
    a = ap.parse_args()
    config, index_cfg = parse_overrides(a.overrides)
    if a.build_only:
        for mode in sorted({mode_of(s) for s in (a.sets or ["dev", "test"])}, reverse=True):
            log(f"[cf] index of base `{mode}`: {ensure_index(mode, index_cfg)[0]}")
        raise SystemExit(0)
    for name in ("title+10", "title+25rand"):
        log(f"[{a.name}] {name}: {config[name]}  index: {index_cfg}")
    config["_procs"] = a.procs
    run_generator(a.name, make_worker_for(config, index_cfg), sets=a.sets or None, procs=a.procs, chunk=100)
