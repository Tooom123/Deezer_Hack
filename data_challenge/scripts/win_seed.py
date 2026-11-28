"""Windows-side uploader (when WSL has no HTTPS): push the metadata arrays to the Modal volume in 40 MB pieces.

  <venv>\\Scripts\\python.exe win_seed.py <data dir>          -> /seed3/<key>.NNN + <key>.count
Pieces already on the volume are skipped; each piece is retried.
"""
import io
import sys
import time
from pathlib import Path

import modal

data = Path(sys.argv[1])
vol = modal.Volume.from_name("deezcovery-dc")
try:
    have = {e.path.split("/")[-1] for e in vol.listdir("/seed3")}
except Exception:
    have = set()
STEP = 40 * 1024 * 1024
for rel in ("meta/artist.npy", "meta/album.npy", "meta/poprank.npy", "meta/cf_norm.npy", "meta/cf.npy"):
    key = rel.replace("/", "+")
    f = data / rel
    n = (f.stat().st_size + STEP - 1) // STEP
    with open(f, "rb") as fh:
        for i in range(n):
            name = f"{key}.{i:03d}"
            chunk = fh.read(STEP)
            if name in have:
                continue
            for attempt in range(10):
                try:
                    with vol.batch_upload(force=True) as b:
                        b.put_file(io.BytesIO(chunk), f"/seed3/{name}")
                    break
                except Exception as e:
                    print("retry", name, type(e).__name__, flush=True)
                    time.sleep(5)
            else:
                sys.exit(f"gave up on {name}")
            print(time.strftime("%H:%M:%S"), name, f"({i + 1}/{n})", flush=True)
    with vol.batch_upload(force=True) as b:
        b.put_file(io.BytesIO(str(n).encode()), f"/seed3/{key}.count")
    print(time.strftime("%H:%M:%S"), "COMPLETE", rel, flush=True)
print("SEED3 DONE", flush=True)
