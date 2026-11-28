#!/usr/bin/env bash
# Devin's prefix generator (worktree wt-cfprefix, commit a38cf64) at full size, then features v4 = v3 + prefix
# score/rank/rel, trained like v3 and compared with lgb_lr_v3 on dev.
set -e
export PATH="$HOME/.local/bin:$PATH"
touch /home/wass/track2/Deezer_Hack/data/.heavy.lock
trap 'rm -f /home/wass/track2/Deezer_Hack/data/.heavy.lock' EXIT
cd /home/wass/track2/wt-cfprefix/data_challenge
git -C /home/wass/track2/wt-cfprefix log --oneline -1
time env PYTHONPATH=. DC_PROCS=5 uv run --project /home/wass/track2/Deezer_Hack/data_challenge python -m dc.gen_prefix
R="bash /home/wass/track2/Deezer_Hack/data_challenge/run.sh"
$R env SRC=v3 DST=v4 uv run python -m dc.feats3 rr_train dev dev_uniform holdout test
$R uv run python -m dc.rerank lgb_lr_v4 --ver v4 --objective lambdarank --n-train 27000 --n-valid 3000 --predict dev dev_uniform holdout test
$R uv run python -m dc.harness score lgb_lr_v4 --vs lgb_lr_v3
