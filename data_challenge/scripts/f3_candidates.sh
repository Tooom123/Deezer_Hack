#!/usr/bin/env bash
# Two candidates for the 17 h slot, both with the reference on title-only, compared with f2 (submitted) on dev.
set -e
R="bash /home/wass/track2/Deezer_Hack/data_challenge/run.sh"
S="dev dev_uniform holdout test"
$R uv run python -m dc.ens ens_v3_v2h --ver v3 --models lgb_lr_v3:1 lgb_lr_v2h:1 --sets $S > /dev/null
$R uv run python -m dc.compose_run f3a lgb_lr_v3 ref_v0 title_only --sets $S > /dev/null
$R uv run python -m dc.compose_run f3b ens_v3_v2h ref_v0 title_only --sets $S > /dev/null
for r in f3a f3b; do
  echo "== $r"
  $R uv run python -m dc.harness score $r --vs f2 | grep -E 'ALL|bootstrap'
done
