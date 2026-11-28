#!/usr/bin/env bash
# Finalist f13a (run produced in the GPU tree, scored here) = m_lgb_v9p x3 + m_lgb_v9a + m_lgb_v8 + m_lgb_v8b, where
# v9p = v9a + the px block (P(candidate | visible track), title conditioned on the visible tracks; dc/pairx.py).
# Reference: f11t = the submitted f11 rebuilt in the same tree.
set -e
R="bash /home/wass/track2/Deezer_Hack/data_challenge/run.sh"
bash /home/wass/track2/Deezer_Hack/data_challenge/scripts/pull_aws_runs.sh f13a m9p | grep -v 'f11 (submitted'
CSV=data_challenge/submissions/2026-11-28_f13a_px.csv
for V in f11t f12b; do echo "== dev: f13a vs $V"; $R uv run python -m dc.harness score f13a --vs $V | grep -E 'ALL|bootstrap|title|notitle'; done
$R uv run python -m dc.harness holdout f13a --vs f11t --reason "finaliste fige f13a = m_lgb_v9p x3 + m_lgb_v9a + m_lgb_v8 + m_lgb_v8b (bloc px : P(candidat | visible) et titre conditionnel), contre f11t = f11 soumis reconstruit dans le meme arbre" | grep -E 'ALL|bootstrap|title|notitle'
$R uv run python -m dc.make_csv f13a $CSV
$R uv run --with pyarrow python data_challenge/validate_submission.py $CSV
date +%H:%M:%S
