#!/usr/bin/env bash
# Candidates for the 18 h slot (reference kept on title-only), compared with f3b (submitted) on dev.
set -e
R="bash /home/wass/track2/Deezer_Hack/data_challenge/run.sh"
S="dev dev_uniform holdout test"
$R uv run python -m dc.ens ens_v5_v3 --ver v5 --models lgb_lr_v5:2 lgb_lr_v3:1 lgb_lr_v2h:1 --sets $S > /dev/null
$R uv run python -m dc.compose_run f5a lgb_lr_v5 ref_v0 title_only --sets $S > /dev/null
$R uv run python -m dc.compose_run f5b ens_v5_v3 ref_v0 title_only --sets $S > /dev/null
for r in f5a f5b; do
  echo "== $r"
  $R uv run python -m dc.harness score $r --vs f3b | grep -E 'ALL|bootstrap'
done
