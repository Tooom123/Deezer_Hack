# Machine 1 (CPU): audio features. Waits for the reduced audio arrays on the hub (sent by the laptop at low rate),
# builds the block `au` (dc/audio_feats.py) and tests it in the second pass: v9z = v9y + au, against m9y on dev.
set -e
S="dev dev_uniform holdout test"
D=../data/audio_small; mkdir -p $D
until ssh relay 'test -f /vol/out/audio_small/audio_pca_a.npy && [ $(stat -c %s /vol/out/audio_small/audio_pca_a.npy) -ge 313416576 ]' 2>/dev/null; do sleep 30; done
sleep 45                                                     # let the sender finish its last write
rsync -a relay:/vol/out/audio_small/audio_tid.npy relay:/vol/out/audio_small/audio_scale.npy relay:/vol/out/audio_small/audio_pca_a.npy $D/
ls -la $D
AU_FULL=0 DC_PROCS=30 python -m dc.audio_feats rr_train $S
export LGB_THREADS=40 NN_NAMES="nnp1 ease_l3000 ease_l300 x_cknn_vote x_cknn_item" V9_RAW="px st prf tk au" V9_DST=v9z
python -m dc.feats9 rr_train $S
python -m dc.rerank m_lgb_v9z --ver v9z --objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000 --predict $S | grep --line-buffered -E 'train:|best iteration|gain'
python -m dc.compose_run m9z2 m_lgb_v9z ref_v0 title_only --sets $S > /dev/null
echo "== m9z2 (v9y + audio) vs m9y"; python -m dc.harness score m9z2 --vs m9y | grep -E 'ALL|bootstrap|title|notitle'
echo "AUDIO DONE $(date -u +%H:%M:%S)"
