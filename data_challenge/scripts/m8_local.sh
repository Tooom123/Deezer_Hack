#!/usr/bin/env bash
# Bring back the models trained on Modal (100,000-query rr_train) and score them on the laptop's own v8 features
# (same candidates and rows as every local model, so they blend with them), against f9 (submitted).
#   bash scripts/m8_local.sh pull m_lgb_v8b [m_lgb_v8 ...]     download + predict + score each one alone (run m8l_<name>)
#   bash scripts/m8_local.sh blend <run> name:w [name:w ...]   blend, compose with the reference on title-only, score vs f9
set -e
export PATH="$HOME/.local/bin:$PATH"
R="bash /home/wass/track2/Deezer_Hack/data_challenge/run.sh"
D=/home/wass/track2/Deezer_Hack/data
S="dev dev_uniform holdout test"
cd /home/wass/track2/Deezer_Hack/data_challenge
CMD=$1; shift
if [ "$CMD" = pull ]; then
  for M in "$@"; do
    for E in txt json; do
      uv run --with modal modal volume get --force deezcovery-dc "/out/models/$M.$E" "$D/models/" 2>&1 | grep -i error || true
    done
    ls -la $D/models/$M.*
    $R uv run python -m dc.rerank $M --ver v8 --predict-only --predict $S
    $R uv run python -m dc.compose_run m8l_$M $M ref_v0 title_only --sets $S > /dev/null
    echo "== m8l_$M (Modal model alone) vs f9"
    $R uv run python -m dc.harness score m8l_$M --vs f9 | grep -E 'ALL|bootstrap'
  done
else
  RUN=$1; shift
  $R uv run python -m dc.ens ens_$RUN --ver v8 --models "$@" --sets $S > /dev/null
  $R uv run python -m dc.compose_run $RUN ens_$RUN ref_v0 title_only --sets $S > /dev/null
  echo "== $RUN ($*) vs f9"
  $R uv run python -m dc.harness score $RUN --vs f9 | grep -E 'ALL|bootstrap'
fi
date +%H:%M:%S
