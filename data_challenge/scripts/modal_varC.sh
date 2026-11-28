#!/usr/bin/env bash
# Modal (CPU): top 300 candidates instead of 500 (training and ranking), on v9, 100,000-query rr_train. Reference: m9b.
set -e
S="dev dev_uniform holdout test"
LGB_THREADS=16 python -m dc.rerank m_lgb_v9_r300 --ver v9 --objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000 --max-rank 300 --predict $S
python -m dc.compose_run m9_r300 m_lgb_v9_r300 ref_v0 title_only --sets $S
python -m dc.harness score m9_r300 --vs m9b
echo "VARC DONE"
