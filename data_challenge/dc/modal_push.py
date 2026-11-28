"""Push a column range of a feature matrix to the Modal volume as small compressed chunks, with retries.

The hackathon wifi resets long uploads; chunks of ~1M rows (zstd-compressed npz) survive it.
  uv run --with modal python -m dc.modal_push <ver> <set> [col0 col1]   -> /feats/<ver>/<set>.c<col0>-<col1>/part_XXXX.npz
The remote side (dc.modal_rank.load_matrix) concatenates the parts. Already-uploaded parts are skipped.
"""
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import numpy as np

from dc.common import FEATS, log

ver, set_name = sys.argv[1], sys.argv[2]
X = np.load(FEATS / ver / f"{set_name}.X.npy", mmap_mode="r")
c0, c1 = (int(sys.argv[3]), int(sys.argv[4])) if len(sys.argv) > 4 else (0, X.shape[1])
remote = f"/feats/{ver}/{set_name}.c{c0}-{c1}"
STEP = 1_000_000
have = subprocess.run(["modal", "volume", "ls", "deezcovery-dc", remote], capture_output=True, text=True).stdout
n_parts = (len(X) + STEP - 1) // STEP
with tempfile.TemporaryDirectory() as tmp:
    for i in range(n_parts):
        name = f"part_{i:04d}.npz"
        if name in have:
            continue
        p = Path(tmp) / name
        np.savez_compressed(p, x=np.asarray(X[i * STEP:(i + 1) * STEP, c0:c1]))
        for attempt in range(8):
            r = subprocess.run(["modal", "volume", "put", "--force", "deezcovery-dc", str(p), f"{remote}/{name}"],
                               capture_output=True, text=True)
            if r.returncode == 0 and "Error" not in r.stdout + r.stderr:
                break
            time.sleep(5)
        else:
            sys.exit(f"upload of {name} failed 8 times")
        log(f"{remote}/{name} ({p.stat().st_size / 1e6:.0f} MB) [{i + 1}/{n_parts}]")
        p.unlink()
log(f"done: {remote}, {n_parts} parts, {len(X):,} rows")
