#!/usr/bin/env bash
# Finalist f12 (runs produced in the GPU tree, scored here): m9a = LightGBM on v9a (v8 + neural prefix scorer nnp1 +
# EASE lambda 3000 and 300), f12b = m_lgb_v9a x2 + m_lgb_v8 + m_lgb_v8b. Reference: f11t = the submitted f11 rebuilt in
# the same tree (identical to f11 on the test).   bash scripts/f12_final.sh score | final <run>
set -e
R="bash /home/wass/track2/Deezer_Hack/data_challenge/run.sh"
if [ "$1" = score ]; then
  for X in m9a f12b; do echo "== $X vs f11t"; $R uv run python -m dc.harness score $X --vs f11t | grep -E 'ALL|bootstrap'; done
else
  CSV=data_challenge/submissions/2026-11-28_f12_$2.csv
  $R uv run python -m dc.harness holdout $2 --vs f11t --reason "finaliste fige f12 = $2 (features v9a : v8 + scoreur neuronal nnp1 + EASE ; arbre GPU, rr_train 100 000), contre f11t = f11 soumis reconstruit dans le meme arbre ; creneau ouvert depuis 22 h 20" | grep -E 'ALL|bootstrap|title|notitle'
  $R uv run python -m dc.make_csv $2 $CSV
  $R uv run --with pyarrow python data_challenge/validate_submission.py $CSV
fi
date +%H:%M:%S
