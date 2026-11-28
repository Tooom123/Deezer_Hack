#!/usr/bin/env bash
# Modal stage 2b (runs beside stage 2, once the v8 features are on the volume): a second, faster LightGBM on the
# same 100,000-query rr_train (the laptop's default settings: lr 0.08, 127 leaves), for an earlier model and for the blend.
set -e
D=/vol/data
until [ -f $D/.done/feats_v8 ]; do echo "waiting for feats_v8 $(date +%H:%M:%S)"; sleep 60; python -c "import modal; modal.Volume.from_name('deezcovery-dc').reload()" 2>/dev/null || true; done
python -m dc.rerank m_lgb_v8b --ver v8 --objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000 \
    --predict dev dev_uniform holdout test
python -m dc.compose_run m8b m_lgb_v8b ref_v0 title_only --sets dev dev_uniform holdout test
python -m dc.harness score m8b --vs ref_v0
mkdir -p /vol/out/runs /vol/out/preds /vol/out/models
cp -r $D/runs/m_lgb_v8b $D/runs/m8b /vol/out/runs/
cp -r $D/preds/m_lgb_v8b /vol/out/preds/
cp $D/models/m_lgb_v8b.* /vol/out/models/
echo "STAGE2B DONE $(date +%H:%M:%S)"
