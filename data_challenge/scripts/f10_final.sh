#!/usr/bin/env bash
# Finalist f10 = the Modal model m_lgb_v8b alone (run m8l_m_lgb_v8b), reference on title-only: holdout vs f9, CSV, validation.
set -e
R="bash /home/wass/track2/Deezer_Hack/data_challenge/run.sh"
S="dev dev_uniform holdout test"
CSV=data_challenge/submissions/2026-11-28_f10_modal_v8b.csv
$R uv run python -m dc.compose_run f10 m_lgb_v8b ref_v0 title_only --sets $S > /dev/null
$R uv run python -m dc.harness score f10 --vs f9
$R uv run python -m dc.harness holdout f10 --vs f9 --reason "finaliste fige f10 = m_lgb_v8b seul (LightGBM v8 entraine sur Modal, rr_train 100 000), reference sur titre seul, creneau ouvert depuis 20 h 06"
$R uv run python -m dc.make_csv f10 $CSV
$R uv run --with pyarrow python data_challenge/validate_submission.py $CSV
date +%H:%M:%S
