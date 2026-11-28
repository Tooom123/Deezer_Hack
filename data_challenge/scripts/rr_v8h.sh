#!/usr/bin/env bash
# v8 features, bigger trees and slower learning rate (the setting that gave +0.0006 on v2), compared with lgb_lr_v8.
set -e
R="bash /home/wass/track2/Deezer_Hack/data_challenge/run.sh"
touch /home/wass/track2/Deezer_Hack/data/.heavy.lock
trap 'rm -f /home/wass/track2/Deezer_Hack/data/.heavy.lock' EXIT
$R uv run python -m dc.rerank lgb_lr_v8h --ver v8 --objective lambdarank --n-train 22000 --n-valid 3000 --lr 0.05 --leaves 255 --min-leaf 100 --trunc 120 --rounds 3000 --predict dev dev_uniform holdout test
$R uv run python -m dc.harness score lgb_lr_v8h --vs lgb_lr_v8
