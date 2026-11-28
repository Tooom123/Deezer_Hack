#!/usr/bin/env bash
# Generators cf (Devin, FAISS on collaborative embeddings) and knn_K1000_a2 at full size, features v7, train, compare with v6.
set -e
R="bash /home/wass/track2/Deezer_Hack/data_challenge/run.sh"
touch /home/wass/track2/Deezer_Hack/data/.heavy.lock
trap 'rm -f /home/wass/track2/Deezer_Hack/data/.heavy.lock' EXIT
$R env DC_PROCS=5 uv run python -m dc.gen_cf
$R uv run python -m dc.gen_knn K1000_a2
$R uv run python -m dc.feats7 rr_train dev dev_uniform holdout test
$R uv run python -m dc.rerank lgb_lr_v7 --ver v7 --objective lambdarank --n-train 22000 --n-valid 3000 --predict dev dev_uniform holdout test
$R uv run python -m dc.harness score lgb_lr_v7 --vs lgb_lr_v6
