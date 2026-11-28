#!/usr/bin/env bash
# Finalist f11 = rank average of the two Modal models (m_lgb_v8 + m_lgb_v8b), reference on title-only (run built by
# `scripts/m8_local.sh blend f11 m_lgb_v8:1 m_lgb_v8b:1`): holdout vs f9, CSV, validation.
set -e
R="bash /home/wass/track2/Deezer_Hack/data_challenge/run.sh"
CSV=data_challenge/submissions/2026-11-28_f11_modal_blend.csv
$R uv run python -m dc.harness holdout f11 --vs f9 --reason "finaliste fige f11 = moyenne des rangs m_lgb_v8 + m_lgb_v8b (Modal, rr_train 100 000), reference sur titre seul ; remplace f10 (non soumis) pour le creneau ouvert depuis 20 h 06" | grep -E 'ALL|bootstrap'
$R uv run python -m dc.make_csv f11 $CSV
$R uv run --with pyarrow python data_challenge/validate_submission.py $CSV
date +%H:%M:%S
