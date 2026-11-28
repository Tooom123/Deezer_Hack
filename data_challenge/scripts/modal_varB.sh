#!/usr/bin/env bash
# Modal (CPU): binary objective against lambdarank, on v9 (v8 + nnp1), 100,000-query rr_train. Reference: m9b.
set -e
S="dev dev_uniform holdout test"
LGB_THREADS=16 python -m dc.rerank m_lgb_v9_bin --ver v9 --objective binary --n-train 97000 --n-valid 3000 --rounds 3000 --predict $S
python -m dc.compose_run m9_bin m_lgb_v9_bin ref_v0 title_only --sets $S
python -m dc.harness score m9_bin --vs m9b
echo "VARB DONE"
