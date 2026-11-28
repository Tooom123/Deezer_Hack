#!/usr/bin/env bash
# Re-ranker v2, bigger trees and slower learning rate, compared with lgb_lr_v2 on dev.
set -e
R="bash /home/wass/track2/Deezer_Hack/data_challenge/run.sh"
touch /home/wass/track2/Deezer_Hack/data/.heavy.lock
trap 'rm -f /home/wass/track2/Deezer_Hack/data/.heavy.lock' EXIT
$R uv run python -m dc.rerank lgb_lr_v2h --ver v2 --objective lambdarank --n-train 27000 --n-valid 3000 --lr 0.05 --leaves 255 --min-leaf 100 --trunc 120 --rounds 3000
$R uv run python -m dc.harness score lgb_lr_v2h --vs lgb_lr_v2
