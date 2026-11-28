#!/usr/bin/env bash
# Re-ranker v1 with all of rr_train (30,000 queries instead of 18,000), compared with lgb_lr_v1 on dev.
set -e
R="bash /home/wass/track2/Deezer_Hack/data_challenge/run.sh"
touch /home/wass/track2/Deezer_Hack/data/.heavy.lock
trap 'rm -f /home/wass/track2/Deezer_Hack/data/.heavy.lock' EXIT
$R uv run python -m dc.feats rr_train
$R uv run python -m dc.rerank lgb_lr_v1b --objective lambdarank --n-train 27000 --n-valid 3000
$R uv run python -m dc.harness score lgb_lr_v1b --vs lgb_lr_v1
