#!/usr/bin/env bash
# Union quotas: candidates per query and real ceiling on dev.
R="bash /home/wass/track2/Deezer_Hack/data_challenge/run.sh"
for spec in "knn_ref:500 knn_next:500" "knn_ref:400 knn_next:400" "knn_ref:300 knn_next:300"; do
  echo "== $spec"
  $R uv run python -m dc.union u_t $spec --sets dev 2>&1 | tail -1
  $R uv run python -m dc.harness ceiling u_t --sets dev 2>&1 | grep ALL
done
