#!/usr/bin/env bash
# Laptop: bring back runs produced on the GPU machine (sent to /out/aws/runs through the relay) into data/runs/,
# then check that the tree's rebuild of f11 (f11t) proposes the same test tracks as the f11 that was submitted.
#   bash scripts/pull_aws_runs.sh <run> [<run> ...]
export PATH="$HOME/.local/bin:$PATH"
D=/home/wass/track2/Deezer_Hack/data
cd /home/wass/track2/Deezer_Hack/data_challenge
for R in "$@"; do
  rm -rf "$D/runs/$R.tmp"; mkdir -p "$D/runs/$R.tmp"
  uv run --with modal modal volume get --force deezcovery-dc "/out/aws/runs/$R" "$D/runs/$R.tmp/" 2>&1 | tr '\r' '\n' | grep -iE 'error|not found'
  if [ -f "$D/runs/$R.tmp/$R/test.parquet" ]; then rm -rf "$D/runs/$R"; mv "$D/runs/$R.tmp/$R" "$D/runs/$R"; fi
  rm -rf "$D/runs/$R.tmp"; ls "$D/runs/$R" | tr '\n' ' '; echo "<- $R"
done
bash run.sh uv run python - <<'EOF' 2>&1 | grep -v -i warn
import numpy as np
from dc.common import Queries, load_run, KEY
for s in ("test", "dev"):
    q = Queries(s)
    try:
        a, b = load_run("f11", q), load_run("f11t", q)
    except Exception as e:
        print("no comparison:", e); break
    ka = np.repeat(np.arange(q.n), np.diff(a[0])) * KEY + a[1]
    kb = np.repeat(np.arange(q.n), np.diff(b[0])) * KEY + b[1]
    same = np.isin(ka, kb)
    per = np.bincount(ka[same] // KEY, minlength=q.n) / 50
    print(f"[{s}] f11 (submitted, laptop tree) vs f11t (GPU tree): mean overlap of the two top-50 {per.mean():.4f}; "
          f"identical sets for {np.mean(per == 1):.3f} of the queries; same order for {np.mean([np.array_equal(a[1][a[0][i]:a[0][i+1]], b[1][b[0][i]:b[0][i+1]]) for i in range(q.n)]):.3f}")
EOF
