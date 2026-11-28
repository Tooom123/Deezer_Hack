"""Inverted index of each base: for every tid, the base rows that contain it and its 0-based position in the row.

Writes data/base/<mode>/inv_ptr.npy (int64, n_items+1), inv_row.npy (int32), inv_pos.npy (int16); rows ascending per tid.
  uv run python -m dc.build_inv
"""
import numpy as np

from dc.common import BASE, Base, log

for mode in ("val", "full"):
    b = Base(mode)
    seq = np.asarray(b.seq)
    rows = np.repeat(np.arange(b.n_rows, dtype=np.int32), b.lens)
    pos = (np.arange(len(seq), dtype=np.int64) - b.indptr[rows]).astype(np.int16)
    order = np.argsort(seq, kind="stable")
    ptr = np.zeros(b.n_items + 1, np.int64)
    np.cumsum(b.freq, out=ptr[1:])
    np.save(BASE / mode / "inv_ptr.npy", ptr)
    np.save(BASE / mode / "inv_row.npy", rows[order])
    np.save(BASE / mode / "inv_pos.npy", pos[order])
    log(f"inverted index of base `{mode}`: {len(seq):,} postings, longest playlist {b.lens.max()}")
    del seq, rows, pos, order
