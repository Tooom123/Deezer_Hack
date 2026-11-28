#!/usr/bin/env bash
# Modal (CPU): one model per scenario against the single model, on v9, 100,000-query rr_train. Reference: m9b.
set -e
S="dev dev_uniform holdout test"
for K in 1 2 3 5 4; do
  LGB_THREADS=16 python -m dc.rerank m_lgb_v9_s$K --ver v9 --objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000 --train-scen $K --predict $S
done
python -m dc.merge_preds m_lgb_v9_ps --ver v9 --default m_lgb_v9b --scen 1:m_lgb_v9_s1 2:m_lgb_v9_s2 3:m_lgb_v9_s3 4:m_lgb_v9_s4 5:m_lgb_v9_s5 --sets $S
python -m dc.ens ens_v9_ps --ver v9 --models m_lgb_v9_ps:1 --sets $S
python -m dc.compose_run m9_ps ens_v9_ps ref_v0 title_only --sets $S
python -m dc.harness score m9_ps --vs m9b
echo "VARD DONE"
