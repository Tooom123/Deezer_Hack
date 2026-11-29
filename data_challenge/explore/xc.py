"""Explorer helpers. The worktree has a `data` symlink to the orchestrator's data/ (read-only for us, except
data/explore/ and data/cands/x_*/). Run from data_challenge/:  bash explore/run.sh explore.<module>
On Modal (explore/modal_x.py) data/ is the orchestrator's 100,000-query tree and DC_EXPLORE=/vol/explore.
"""
import os
from pathlib import Path

import numpy as np
import pyarrow.parquet as pq

from dc.common import CANDS, DATA, VAL, Queries

X = Path(os.environ.get("DC_EXPLORE", DATA / "explore"))
ON_MODAL = bool(os.environ.get("ON_MODAL"))
THREADS = int(os.environ.get("LGB_THREADS", 4))
QDIR = X / "queries"
SEED = 20261128


def subset(q: Queries, qids):
    """Restrict a Queries object to the given qids (kept in the order of `qids`)."""
    idx = q.index_of(np.asarray(qids))
    assert (idx >= 0).all()
    lens = np.diff(q.seed_ptr)[idx]
    seeds = np.concatenate([q.seeds(i) for i in idx]) if len(idx) else np.zeros(0, np.int32)
    q.qid, q.scen = q.qid[idx], q.scen[idx]
    q.titles = [q.titles[i] for i in idx]
    q.seed_tid = seeds.astype(np.int32)
    q.seed_ptr = np.concatenate([[0], np.cumsum(lens)]).astype(np.int64)
    q.n = len(idx)
    return q


def stratified(q: Queries, n, seed):
    """n qids with the scenario mix of q (largest remainders), fixed seed."""
    rng = np.random.default_rng(seed)
    scen = q.scen
    vals, cnt = np.unique(scen, return_counts=True)
    raw = cnt * n / len(scen)
    k = np.floor(raw).astype(int)
    for i in np.argsort(-(raw - k))[: n - k.sum()]:
        k[i] += 1
    out = []
    for v, c in zip(vals, k):
        out.append(rng.choice(q.qid[scen == v], c, replace=False))
    out = np.concatenate(out)
    return out[rng.permutation(len(out))]


def load_qids(name):
    return np.load(QDIR / f"{name}.npy")


def cands_for(gen, set_name, qids, n=1000):
    """(qid, tid, rank) rows of generator `gen` for the given qids, rank from 0 by decreasing score."""
    import pyarrow.compute as pc
    import pyarrow.dataset as ds
    t = ds.dataset(CANDS / gen / f"{set_name}.parquet").to_table(filter=pc.field("qid").isin(list(map(int, qids))))
    qid, tid, sc = t["qid"].to_numpy(), t["tid"].to_numpy(), t["score"].to_numpy()
    o = np.lexsort((tid, -sc, qid))
    qid, tid = qid[o], tid[o]
    first = np.r_[0, np.flatnonzero(np.diff(qid)) + 1]
    start = np.repeat(first, np.diff(np.r_[first, len(qid)]))
    rank = np.arange(len(qid)) - start
    m = rank < n
    return qid[m], tid[m].astype(np.int32), rank[m].astype(np.int32)
