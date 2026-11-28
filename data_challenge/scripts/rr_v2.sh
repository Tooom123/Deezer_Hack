#!/usr/bin/env bash
# Re-ranker v2 (features v1 + transitions, position and artist mass), all of rr_train, compared with lgb_lr_v1b on dev.
set -e
R="bash /home/wass/track2/Deezer_Hack/data_challenge/run.sh"
touch /home/wass/track2/Deezer_Hack/data/.heavy.lock
trap 'rm -f /home/wass/track2/Deezer_Hack/data/.heavy.lock' EXIT
$R uv run python -m dc.feats2 rr_train dev dev_uniform
$R uv run python -m dc.rerank lgb_lr_v2 --ver v2 --objective lambdarank --n-train 27000 --n-valid 3000
$R uv run python -m dc.harness score lgb_lr_v2 --vs lgb_lr_v1b
$R uv run python -m dc.feats2 holdout test
$R uv run python -m dc.rerank lgb_lr_v2 --ver v2 --predict-only --predict holdout test
$R uv run python -m dc.rerank lgb_lr_v1b --predict-only --predict holdout test
