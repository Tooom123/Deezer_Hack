#!/usr/bin/env bash
# Full-size continuation-neighbourhood candidates for every set, then its real ceiling on dev.
set -e
R="bash /home/wass/track2/Deezer_Hack/data_challenge/run.sh"
touch /home/wass/track2/Deezer_Hack/data/.heavy.lock
trap 'rm -f /home/wass/track2/Deezer_Hack/data/.heavy.lock' EXIT
$R env DC_PROCS=5 uv run python -m dc.gen_knn_next
$R uv run python -m dc.harness ceiling knn_ref knn_next --sets dev
