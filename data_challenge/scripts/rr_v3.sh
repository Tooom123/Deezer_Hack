#!/usr/bin/env bash
# Features v3 (v2 + knn_next score/rank/rel) on the same knn_ref top-500 rows, train like v2, compare with lgb_lr_v2.
set -e
R="bash /home/wass/track2/Deezer_Hack/data_challenge/run.sh"
touch /home/wass/track2/Deezer_Hack/data/.heavy.lock
trap 'rm -f /home/wass/track2/Deezer_Hack/data/.heavy.lock' EXIT
$R uv run python -m dc.feats3 rr_train dev dev_uniform holdout test
$R uv run python -m dc.rerank lgb_lr_v3 --ver v3 --objective lambdarank --n-train 27000 --n-valid 3000 --predict dev dev_uniform holdout test
$R uv run python -m dc.harness score lgb_lr_v3 --vs lgb_lr_v2
