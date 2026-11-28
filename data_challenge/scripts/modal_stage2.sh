#!/usr/bin/env bash
# Modal stage 2: features v1 -> v8 for every set (rr_train = 100,000 playlists), LightGBM lambdarank on v8,
# runs and raw predictions copied to /vol/out for the laptop. Idempotent (markers in data/.done/).
set -e
D=/vol/data
step() { [ -f "$D/.done/$1" ] && { echo "skip $1"; return 1; }; echo "=== $1 $(date +%H:%M:%S)"; return 0; }
ok() { touch "$D/.done/$1"; }
[ -f $D/.done/gens ] || { echo "stage 1 not finished"; exit 3; }

if step unseed_meta; then
  mkdir -p $D/meta
  until [ -f /vol/seed2/meta+cf.npy.count ]; do echo "waiting for the embeddings upload $(date +%H:%M:%S)"; sleep 120; done
  for C in $(ls /vol/seed2 | grep -E '^meta\+.*\.count$'); do
    KEY=${C%.count}; OUT="$D/$(echo "$KEY" | tr '+' '/')"
    cat /vol/seed2/$KEY.gz.* | gunzip > "$OUT"
  done
  ls -la $D/meta
  ok unseed_meta
fi
SETS="rr_train dev dev_uniform holdout test"
F=$D/feats
if step feats_v1; then python -m dc.feats $SETS; ok feats_v1; fi
if step feats_v2; then python -m dc.feats2 $SETS; rm -f $F/v1/rr_train.X.npy; ok feats_v2; fi
if step feats_v4; then
  SRC=v2 DST=v3 python -m dc.feats3 $SETS; rm -f $F/v2/rr_train.X.npy
  SRC=v3 DST=v4 python -m dc.feats3 $SETS; rm -f $F/v3/rr_train.X.npy
  ok feats_v4
fi
if step feats_v5; then python -m dc.feats5 $SETS; rm -f $F/v4/rr_train.X.npy; ok feats_v5; fi
if step feats_v6; then python -m dc.feats6 $SETS; rm -f $F/v5/rr_train.X.npy; ok feats_v6; fi
if step feats_v8; then python -m dc.feats8 $SETS; rm -f $F/v6/rr_train.X.npy; ok feats_v8; fi
if step train_m8; then
  python -m dc.rerank m_lgb_v8 --ver v8 --objective lambdarank --n-train 97000 --n-valid 3000 \
      --lr 0.05 --leaves 255 --min-leaf 100 --trunc 120 --rounds 3000 --predict dev dev_uniform holdout test
  python -m dc.compose_run m8 m_lgb_v8 ref_v0 title_only --sets dev dev_uniform holdout test
  python -m dc.harness score m8 --vs ref_v0
  mkdir -p /vol/out/runs /vol/out/preds /vol/out/models
  cp -r $D/runs/m_lgb_v8 $D/runs/m8 $D/runs/ref_v0 /vol/out/runs/
  cp -r $D/preds/m_lgb_v8 /vol/out/preds/
  cp $D/models/m_lgb_v8.* /vol/out/models/
  ok train_m8
fi
echo "STAGE2 DONE $(date +%H:%M:%S)"
