#!/usr/bin/env bash
# Modal stage 1: rebuild data/ from the seed, enlarge rr_train to 100,000 playlists, regenerate every candidate file
# and the reference run. Idempotent: finished steps leave a marker in data/.done/.
set -e
D=/vol/data
mkdir -p $D/.done $D/val $D/cache $D/meta $D/playlists/train $D/playlists/test-input $D/logs
step() { [ -f "$D/.done/$1" ] && { echo "skip $1"; return 1; }; echo "=== $1 $(date +%H:%M:%S)"; return 0; }
ok() { touch "$D/.done/$1"; }

if step unseed; then
  for KEY in $(ls /vol/seed | sed -E 's/\.[0-9]{3}$//' | sort -u); do
    cat /vol/seed/$KEY.* > "$D/$(echo "$KEY" | tr '+' '/')"
  done
  ls -la $D/val $D/cache $D/meta
  ok unseed
fi
if step bases; then
  # same code as the laptop: the draw is seeded and the cache identical, so every set is reproduced exactly
  cp $D/val/heldout_pids.npy /tmp/heldout_ref.npy
  for f in dev holdout lock rr_train dev_uniform test; do cp $D/val/$f.parquet /tmp/ref_$f.parquet; done
  FORCE=1 python -m dc.split
  python - <<'EOF'
import numpy as np, pyarrow.parquet as pq
assert (np.load("/tmp/heldout_ref.npy") == np.load("/vol/data/val/heldout_pids.npy")).all(), "held-out playlists differ"
for f in ("dev", "holdout", "lock", "rr_train", "dev_uniform", "test"):
    a, b = pq.read_table(f"/tmp/ref_{f}.parquet"), pq.read_table(f"/vol/data/val/{f}.parquet")
    assert a.equals(b), f"{f} differs from the laptop draw"
print("split reproduced exactly")
EOF
  EXTRA=70000 python -m dc.split_more
  python -m dc.build_inv
  ok bases
fi
if step gens; then
  python -m dc.gen_title
  python -m dc.gen_knn ref
  python -m dc.gen_knn_next
  python -m dc.gen_prefix
  python -m dc.make_run ref_v0 knn_ref
  python -m dc.harness score ref_v0
  ok gens
fi
echo "STAGE1 DONE $(date +%H:%M:%S)"
