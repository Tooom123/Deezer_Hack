"""Shared paths, loaders, the candidate-file contract and the metrics.

Layout (everything under data/, git-ignored):
  data/base/{val,full}/     playlists x tracks base. `val` = train minus every held-out playlist, `full` = all train + controls
  data/val/<set>.parquet    queries: qid, scen, title (null when not given), seeds (ordered tids); test also has playlist_id
  data/val/<set>_hidden.parquet   qid, hidden (tids). Generators never read these.
  data/cands/<gen>/<set>.parquet  qid, tid, score: sorted by qid then score desc, at most 1000 rows per query, no seed
  data/runs/<run>/<set>.parquet   qid, rank (1..50), tid: a final top-50
Sets: rr_train, dev, dev_uniform, holdout, lock (validation, base `val`) and test (base `full`).

DC_SAMPLE=20 keeps the first 1/20 of every query set and writes under data/cands_s20, data/runs_s20 (for quick tests).
"""
from __future__ import annotations

import datetime as dt
import multiprocessing as mp
import os
import time
from pathlib import Path

import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq
import scipy.sparse as sp

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data"
CACHE = DATA / "cache"
VAL = DATA / "val"
BASE = DATA / "base"
SAMPLE = int(os.environ.get("DC_SAMPLE", "0"))
SUF = f"_s{SAMPLE}" if SAMPLE else ""
CANDS = DATA / f"cands{SUF}"
RUNS = DATA / f"runs{SUF}"
FEATS = DATA / f"feats{SUF}"
MODELS = DATA / f"models{SUF}"
SUBMISSIONS = ROOT / "data_challenge" / "submissions"

# (name, visible tracks, title given, random visible tracks, playlists in the public test)
SCEN = [("title_only", 0, True, False, 702), ("title+1", 1, True, False, 682), ("5_notitle", 5, False, False, 710),
        ("10_notitle", 10, False, False, 722), ("title+10", 10, True, False, 3500), ("title+25rand", 25, True, True, 684)]
SCEN_NAMES = [s[0] for s in SCEN] + ["control"]          # `control`: 1 visible track, no title (test only, not scored)
SCEN_ID = {n: i for i, n in enumerate(SCEN_NAMES)}
VAL_SETS = ("rr_train", "dev", "dev_uniform", "holdout", "lock")
ALL_SETS = VAL_SETS + ("test",)
LOCK_OPENS = dt.datetime(2026, 11, 29, 10, 45)
TOPN = 1000

T0 = time.time()


def log(*a):
    print(f"[{time.time() - T0:6.0f}s]", *a, flush=True)


def mode_of(set_name):
    return "full" if set_name == "test" else "val"


# ---------------------------------------------------------------- base
class Base:
    """Ordered playlists of one base. Rows are base playlists (not the cache pids), columns are tids."""

    def __init__(self, mode):
        d = BASE / mode
        self.mode = mode
        self.seq = np.load(d / "seq.npy", mmap_mode="r")          # int32 tids, playlist order
        self.indptr = np.load(d / "indptr.npy")                   # int64
        self.pid = np.load(d / "pid.npy")                         # cache pid of each row (-1 for controls)
        self.favs = np.load(d / "favs.npy")
        self.freq = np.load(d / "freq.npy")                       # occurrences of each tid inside this base
        self.lens = np.diff(self.indptr)
        self.n_rows = len(self.lens)
        self.n_items = len(self.freq)
        self._titles = self._title_rows = self._M = self._MT = None

    @property
    def titles(self):
        if self._titles is None:
            self._titles = pq.read_table(BASE / self.mode / "titles.parquet")["title"].to_pylist()
        return self._titles

    def title_rows(self):
        """Exact title -> rows of the base playlists carrying it."""
        if self._title_rows is None:
            d = {}
            for r, t in enumerate(self.titles):
                if t:
                    d.setdefault(t, []).append(r)
            self._title_rows = {t: np.asarray(r, np.int32) for t, r in d.items()}
        return self._title_rows

    def M(self):
        """Binary playlists x tracks CSR (float32)."""
        if self._M is None:
            self._M = sp.csr_matrix((np.ones(len(self.seq), np.float32), np.asarray(self.seq), self.indptr),
                                    shape=(self.n_rows, self.n_items))
        return self._M

    def MT(self):
        if self._MT is None:
            self._MT = self.M().T.tocsr()
        return self._MT

    def row(self, r):
        return self.seq[self.indptr[r]:self.indptr[r + 1]]

    def inv(self):
        """Inverted index (built by dc.build_inv): (iptr, irow, ipos). Track t sits in base rows
        irow[iptr[t]:iptr[t+1]] (ascending) at 0-based positions ipos[iptr[t]:iptr[t+1]]."""
        d = BASE / self.mode
        return np.load(d / "inv_ptr.npy"), np.load(d / "inv_row.npy", mmap_mode="r"), np.load(d / "inv_pos.npy", mmap_mode="r")

    def pop_order(self, n=400):
        return np.argsort(-self.freq, kind="stable")[:n].astype(np.int32)

    def song_ids(self):
        p = BASE / self.mode / "song_ids.parquet"
        if p.exists():
            return pq.read_table(p).sort_by("tid")["song_id"].combine_chunks()
        return pq.read_table(CACHE / "tracks_dict.parquet", columns=["tid", "song_id"]).sort_by("tid")["song_id"].combine_chunks()


# ---------------------------------------------------------------- queries
class Queries:
    def __init__(self, set_name):
        t = pq.read_table(VAL / f"{set_name}.parquet")
        if SAMPLE:
            t = t.slice(0, max(1, len(t) // SAMPLE))
        self.set = set_name
        self.qid = t["qid"].to_numpy()
        self.scen = t["scen"].to_numpy()
        self.titles = t["title"].to_pylist()
        s = t["seeds"].combine_chunks()
        off = s.offsets.to_numpy().astype(np.int64)
        self.seed_tid = s.values.to_numpy()[off[0]:off[-1]].astype(np.int32)
        self.seed_ptr = off - off[0]
        self.playlist_id = t["playlist_id"].to_pylist() if "playlist_id" in t.column_names else None
        self.n = len(self.qid)

    def __len__(self):
        return self.n

    def seeds(self, i):
        return self.seed_tid[self.seed_ptr[i]:self.seed_ptr[i + 1]]

    def n_seeds(self):
        return np.diff(self.seed_ptr)

    def items(self):
        """List of (qid, scen, title, seeds) tuples, the unit handed to generator workers."""
        return [(int(self.qid[i]), int(self.scen[i]), self.titles[i], self.seeds(i)) for i in range(self.n)]

    def index_of(self, qids):
        """Position of each qid in this query set (-1 if absent)."""
        order = np.argsort(self.qid, kind="stable")
        pos = np.searchsorted(self.qid[order], qids)
        pos = np.clip(pos, 0, self.n - 1)
        idx = order[pos]
        return np.where(self.qid[idx] == qids, idx, -1)


def load_hidden(q: Queries, reason=None):
    """Hidden tracks aligned with q: (ptr, tids). `holdout` needs a reason (logged), `lock` stays shut until Sunday 10:45."""
    name = q.set
    if name == "test":
        raise ValueError("the test set has no local ground truth")
    if name == "lock" and dt.datetime.now() < LOCK_OPENS:
        raise PermissionError("`lock` stays shut until Sunday 29/11 10:45")
    if name in ("holdout", "lock"):
        if not reason:
            raise PermissionError(f"opening `{name}` needs a reason (one opening per frozen finalist, logged)")
        with open(SUBMISSIONS / "HOLDOUT.md", "a", encoding="utf-8") as f:
            f.write(f"- {dt.datetime.now():%d/%m %H:%M} · `{name}` ouvert · {reason}\n")
    t = pq.read_table(VAL / f"{name}_hidden.parquet")
    h = t["hidden"].combine_chunks()
    off = h.offsets.to_numpy().astype(np.int64)
    vals = h.values.to_numpy().astype(np.int32)
    idx = q.index_of(t["qid"].to_numpy())
    lens = np.zeros(q.n, np.int64)
    keep = idx >= 0
    lens[idx[keep]] = (off[1:] - off[:-1])[keep]
    ptr = np.zeros(q.n + 1, np.int64)
    np.cumsum(lens, out=ptr[1:])
    out = np.empty(ptr[-1], np.int32)
    for j in np.where(keep)[0]:
        i = idx[j]
        out[ptr[i]:ptr[i + 1]] = vals[off[j]:off[j + 1]]
    return ptr, out


# ---------------------------------------------------------------- candidate files
def top_candidates(tids, scores, seeds, n=TOPN):
    """Drop seeds and non-positive scores, keep the n best (ties: smaller tid first)."""
    if len(tids) == 0:
        return np.zeros(0, np.int32), np.zeros(0, np.float32)
    m = scores > 0
    if len(seeds):
        m &= ~np.isin(tids, seeds)
    tids, scores = tids[m], scores[m]
    if len(tids) > n:
        sel = np.argpartition(-scores, n - 1)[:n]
        tids, scores = tids[sel], scores[sel]
    o = np.lexsort((tids, -scores))
    return tids[o].astype(np.int32), scores[o].astype(np.float32)


_FN = None


def _work(chunk):
    res = _FN(chunk)
    qs, ts, ss = [], [], []
    for (qid, _, _, seeds), (t, s) in zip(chunk, res):
        t, s = top_candidates(np.asarray(t), np.asarray(s, np.float32), seeds)
        qs.append(np.full(len(t), qid, np.int64)); ts.append(t); ss.append(s)
    return np.concatenate(qs), np.concatenate(ts), np.concatenate(ss)


def run_generator(name, make_worker, sets=None, procs=6, chunk=200):
    """Write data/cands/<name>/<set>.parquet for every set with the same code.

    make_worker(base) -> fn(list of (qid, scen, title, seeds)) -> list of (tids, scores), one per query.
    Workers are forked after make_worker ran, so whatever it builds is shared copy-on-write.
    """
    global _FN
    procs = int(os.environ.get("DC_PROCS", procs))
    sets = list(sets or ALL_SETS)
    out_dir = CANDS / name
    out_dir.mkdir(parents=True, exist_ok=True)
    for mode in ("val", "full"):
        todo = [s for s in sets if mode_of(s) == mode]
        if not todo:
            continue
        base = Base(mode)
        _FN = make_worker(base)
        log(f"[{name}] base `{mode}` ready ({base.n_rows:,} playlists)")
        with mp.get_context("fork").Pool(procs) as pool:
            for s in todo:
                q = Queries(s)
                items = q.items()
                chunks = [items[i:i + chunk] for i in range(0, len(items), chunk)]
                parts = pool.map(_work, chunks, chunksize=1) if procs > 1 else [_work(c) for c in chunks]
                qid = np.concatenate([p[0] for p in parts]); tid = np.concatenate([p[1] for p in parts])
                score = np.concatenate([p[2] for p in parts])
                o = np.argsort(qid, kind="stable")
                pq.write_table(pa.table({"qid": qid[o], "tid": tid[o], "score": score[o]}), out_dir / f"{s}.parquet",
                               compression="zstd")
                log(f"[{name}] {s}: {len(q):,} queries, {len(qid):,} rows, {len(qid) / max(len(q), 1):.0f} per query")
        _FN = None
        del base


def load_cands(name, q: Queries, n=TOPN, root=None):
    """Candidates of generator `name` aligned with q: (ptr, tid, score), each query sorted by decreasing score."""
    path = (root or CANDS) / name / f"{q.set}.parquet"
    if not path.exists() and SAMPLE:                       # sample mode falls back on the full-size file
        path = DATA / "cands" / name / f"{q.set}.parquet"
    t = pq.read_table(path)
    qid, tid, score = t["qid"].to_numpy(), t["tid"].to_numpy(), t["score"].to_numpy()
    idx = q.index_of(qid)
    keep = idx >= 0
    idx, tid, score = idx[keep], tid[keep], score[keep]
    o = np.lexsort((tid, -score, idx))
    idx, tid, score = idx[o], tid[o], score[o]
    cnt = np.bincount(idx, minlength=q.n)
    ptr = np.zeros(q.n + 1, np.int64)
    np.cumsum(cnt, out=ptr[1:])
    if n < TOPN:
        pos = np.arange(len(idx)) - ptr[idx]
        m = pos < n
        idx, tid, score = idx[m], tid[m], score[m]
        cnt = np.bincount(idx, minlength=q.n)
        np.cumsum(cnt, out=ptr[1:])
    return ptr, tid.astype(np.int32), score.astype(np.float32)


def write_run(name, q: Queries, tops):
    """tops: list of arrays (<= 50 tids each, ranked), aligned with q."""
    d = RUNS / name
    d.mkdir(parents=True, exist_ok=True)
    lens = np.asarray([len(t) for t in tops])
    qid = np.repeat(q.qid, lens)
    rank = np.concatenate([np.arange(1, n + 1) for n in lens]).astype(np.int16) if len(lens) else np.zeros(0, np.int16)
    tid = np.concatenate(tops).astype(np.int32)
    pq.write_table(pa.table({"qid": qid, "rank": rank, "tid": tid}), d / f"{q.set}.parquet", compression="zstd")


def load_run(name, q: Queries):
    """A run aligned with q: (ptr, tid) with each query in rank order."""
    path = RUNS / name / f"{q.set}.parquet"
    if not path.exists() and SAMPLE:
        path = DATA / "runs" / name / f"{q.set}.parquet"
    t = pq.read_table(path)
    idx = q.index_of(t["qid"].to_numpy())
    rank, tid = t["rank"].to_numpy(), t["tid"].to_numpy()
    keep = idx >= 0
    idx, rank, tid = idx[keep], rank[keep], tid[keep]
    o = np.lexsort((rank, idx))
    idx, tid = idx[o], tid[o]
    ptr = np.zeros(q.n + 1, np.int64)
    np.cumsum(np.bincount(idx, minlength=q.n), out=ptr[1:])
    return ptr, tid.astype(np.int32)


# ---------------------------------------------------------------- metrics
W = 1.0 / np.log2(np.arange(2, 52))
CW = np.concatenate([[0.0], np.cumsum(W)])
KEY = np.int64(1) << 24          # tids stay below 2^24 (8.3M tracks)


def hits_of(ptr, tid, hptr, htid):
    """Boolean hit flag for every (query, tid) row, plus the row's query index and position inside its query."""
    nq = len(ptr) - 1
    r = np.repeat(np.arange(nq), np.diff(ptr))
    p = np.arange(len(tid)) - ptr[r]
    hr = np.repeat(np.arange(nq), np.diff(hptr))
    hit = np.isin(r * KEY + tid, hr * KEY + htid)
    return hit, r, p


def per_query(ptr, tid, hptr, htid):
    """NDCG@50 and Recall@50 of each query, exactly as the official evaluate.py."""
    nq = len(ptr) - 1
    hit, r, p = hits_of(ptr, tid, hptr, htid)
    m = p < 50
    nh = np.diff(hptr)
    dcg = np.bincount(r[m], weights=hit[m] * W[p[m]], minlength=nq)
    found = np.bincount(r[m], weights=hit[m], minlength=nq)
    return dcg / CW[np.minimum(nh, 50)], found / nh


def hm(a, b):
    return 2 * a * b / (a + b) if a + b else 0.0


def summary(ndcg, rec, scen):
    """{scenario or ALL: (n, score, ndcg, recall)}"""
    out = {}
    for i, name in enumerate(SCEN_NAMES):
        m = scen == i
        if m.any():
            out[name] = (int(m.sum()), hm(ndcg[m].mean(), rec[m].mean()), ndcg[m].mean(), rec[m].mean())
    out["ALL"] = (len(scen), hm(ndcg.mean(), rec.mean()), ndcg.mean(), rec.mean())
    return out


def paired_bootstrap(a, b, scen, n_boot=1000, seed=7):
    """Paired bootstrap of score(b) - score(a), resampling the same playlists, stratified by scenario.

    a, b: (ndcg, recall) per-query arrays. Returns (observed diff, 5th pct, 95th pct, share of resamples > 0).
    """
    rng = np.random.default_rng(seed)
    sums = np.zeros((4, n_boot))
    n = 0
    for s in np.unique(scen):
        idx = np.where(scen == s)[0]
        draw = idx[rng.integers(0, len(idx), size=(n_boot, len(idx)))]
        for k, v in enumerate((a[0], a[1], b[0], b[1])):
            sums[k] += v[draw].sum(axis=1)
        n += len(idx)
    means = sums / n
    ha = 2 * means[0] * means[1] / (means[0] + means[1])
    hb = 2 * means[2] * means[3] / (means[2] + means[3])
    d = hb - ha
    obs = hm(b[0].mean(), b[1].mean()) - hm(a[0].mean(), a[1].mean())
    return obs, float(np.percentile(d, 5)), float(np.percentile(d, 95)), float((d > 0).mean())


def real_ceiling(ptrs_tids, hptr, htid, Ns=(50, 300, 500, 1000)):
    """Recall ceiling of a perfect re-ranker: mean of min(50, hidden tracks among the top-N candidates) / hidden.

    ptrs_tids: list of (ptr, tid) candidate lists (one per generator); several = union of their top-N.
    Returns {N: per-query ceiling array}.
    """
    nq = len(hptr) - 1
    nh = np.diff(hptr)
    hr = np.repeat(np.arange(nq), nh)
    hkey = hr * KEY + htid
    out = {}
    for N in Ns:
        keys = []
        for ptr, tid in ptrs_tids:
            r = np.repeat(np.arange(nq), np.diff(ptr))
            p = np.arange(len(tid)) - ptr[r]
            keys.append((r * KEY + tid)[p < N])
        keys = np.unique(np.concatenate(keys))
        good = keys[np.isin(keys, hkey)]
        found = np.bincount(good // KEY, minlength=nq)
        out[N] = np.minimum(found, 50) / nh
    return out
