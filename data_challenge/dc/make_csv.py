"""Write the submission CSV of a run (test set, base `full`, controls included).

  uv run python -m dc.make_csv <run> data_challenge/submissions/<file>.csv
Then validate:  uv run python data_challenge/validate_submission.py data_challenge/submissions/<file>.csv
"""
import csv
import sys

import numpy as np
import pyarrow as pa

from dc.common import Base, Queries, load_run, log

run, out = sys.argv[1], sys.argv[2]
q = Queries("test")
ptr, tid = load_run(run, q)
if not (np.diff(ptr) == 50).all():
    sys.exit(f"run `{run}`: {(np.diff(ptr) != 50).sum()} test playlists do not have exactly 50 tracks")
ids = Base("full").song_ids().take(pa.array(tid, pa.int64())).to_pylist()
with open(out, "w", encoding="utf-8", newline="") as f:
    wr = csv.writer(f, lineterminator="\n")
    wr.writerow(("playlist_id", "rank", "track_id"))
    for i in range(q.n):
        wr.writerows((q.playlist_id[i], r + 1, ids[ptr[i] + r]) for r in range(50))
log(f"wrote {out}: {q.n} playlists")
