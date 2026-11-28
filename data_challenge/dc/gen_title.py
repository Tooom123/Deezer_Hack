"""Generator: exact-title counts. Score = number of base playlists with the same exact title that contain the track.

  uv run python -m dc.gen_title [sets...]   -> data/cands/title_exact/<set>.parquet
Queries without a title, or whose title is unknown in the base, get no candidate.
"""
import sys

import numpy as np

from dc.common import run_generator

EMPTY = (np.zeros(0, np.int32), np.zeros(0, np.float32))


def make_worker(base):
    title_rows = base.title_rows()
    seq, indptr = base.seq, base.indptr

    def fn(chunk):
        res = []
        for _, _, title, _ in chunk:
            rows = title_rows.get(title) if title is not None else None
            if rows is None:
                res.append(EMPTY)
                continue
            u, c = np.unique(np.concatenate([seq[indptr[r]:indptr[r + 1]] for r in rows]), return_counts=True)
            res.append((u.astype(np.int32), c.astype(np.float32)))
        return res
    return fn


if __name__ == "__main__":
    run_generator("title_exact", make_worker, sets=sys.argv[1:] or None, procs=6, chunk=100)
