#!/usr/bin/env bash
# Re-ranker v1 on the neighbourhood top 500: features, lambdarank vs binary, scored against the reference on dev.
set -e
R="bash /home/wass/track2/Deezer_Hack/data_challenge/run.sh"
$R env MAX_Q=18000 uv run python -m dc.feats rr_train
$R uv run python -m dc.feats dev dev_uniform
$R uv run python -m dc.rerank lgb_lr_v1 --objective lambdarank
$R uv run python -m dc.harness score lgb_lr_v1 --vs ref_v0
$R uv run python -m dc.rerank lgb_bin_v1 --objective binary
$R uv run python -m dc.harness score lgb_bin_v1 --vs ref_v0
