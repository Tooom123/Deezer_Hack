#!/usr/bin/env bash
# Modal stage 3 (GPU): neural prefix scorer (dc.nn_prefix) -> features v9 -> LightGBM on v9, compared with m8b
# (same settings on v8) inside the Modal tree. Runs, predictions and models copied to /vol/out for the laptop.
set -e
D=/vol/data
step() { [ -f "$D/.done/$1" ] && { echo "skip $1"; return 1; }; echo "=== $1 $(date +%H:%M:%S)"; return 0; }
ok() { touch "$D/.done/$1"; }
nvidia-smi --query-gpu=name,memory.total --format=csv,noheader
if step nn_nnp1; then python -m dc.nn_prefix; ok nn_nnp1; fi
SETS="rr_train dev dev_uniform holdout test"
if step feats_v9; then python -m dc.feats9 $SETS; ok feats_v9; fi
if step train_m9b; then
  LGB_THREADS=16 python -m dc.rerank m_lgb_v9b --ver v9 --objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000 \
      --predict dev dev_uniform holdout test
  python -m dc.compose_run m9b m_lgb_v9b ref_v0 title_only --sets dev dev_uniform holdout test
  python -m dc.harness score m9b --vs m8b
  mkdir -p /vol/out/runs /vol/out/preds /vol/out/models
  cp -r $D/runs/m_lgb_v9b $D/runs/m9b /vol/out/runs/
  cp -r $D/preds/m_lgb_v9b /vol/out/preds/
  cp $D/models/m_lgb_v9b.* /vol/out/models/
  ok train_m9b
fi
echo "STAGE3 DONE $(date +%H:%M:%S)"
