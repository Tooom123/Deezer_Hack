#!/usr/bin/env bash
# Candidates for the 19 h slot (reference kept on title-only), compared with f5a (submitted) on dev.
set -e
R="bash /home/wass/track2/Deezer_Hack/data_challenge/run.sh"
S="dev dev_uniform holdout test"
$R uv run python -m dc.ens ens_v8_v6_v5 --ver v8 --models lgb_lr_v8:2 lgb_lr_v6:1 lgb_lr_v5:1 --sets $S > /dev/null
$R uv run python -m dc.compose_run f8a lgb_lr_v8 ref_v0 title_only --sets $S > /dev/null
$R uv run python -m dc.compose_run f8b ens_v8_v6_v5 ref_v0 title_only --sets $S > /dev/null
for r in f8a f8b; do
  echo "== $r"
  $R uv run python -m dc.harness score $r --vs f5a | grep -E 'ALL|bootstrap'
done
