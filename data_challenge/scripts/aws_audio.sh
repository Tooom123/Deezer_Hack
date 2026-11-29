# Machine 1 (CPU): audio features. Waits for the three reduced audio arrays on the hub (sent by the laptop at low
# rate: audio_pca_a 313,416,576 bytes, audio_scale and audio_tid 19,588,656 bytes each), builds the block `au`
# (dc/audio_feats.py) and tests it in the second pass: v9z = v9u + au, against m9u on dev.
set -e
S="dev dev_uniform holdout test"
D=../data/audio_small; mkdir -p $D
ok() { ssh relay "[ \$(stat -c %s /vol/out/audio_small/$1 2>/dev/null || echo 0) -ge $2 ]" 2>/dev/null; }
until ok audio_pca_a.npy 313416576 && ok audio_scale.npy 19588656 && ok audio_tid.npy 19588656; do sleep 30; done
sleep 30                                                     # let the sender finish its last write
rsync -a relay:/vol/out/audio_small/audio_tid.npy relay:/vol/out/audio_small/audio_scale.npy relay:/vol/out/audio_small/audio_pca_a.npy $D/
ls -la $D
AU_FULL=0 DC_PROCS=24 python -m dc.audio_feats rr_train $S
export LGB_THREADS=24 NN_NAMES="nnp1 ease_l3000 ease_l300 x_cknn_vote x_cknn_item s1_ens" V9_RAW="px st prf tk au" V9_DST=v9z
python -m dc.feats9 rr_train $S
python -m dc.rerank m_lgb_v9z --ver v9z --objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000 --predict $S | grep --line-buffered -E 'train:|best iteration|gain'
python -m dc.compose_run m9z2 m_lgb_v9z ref_v0 title_only --sets $S > /dev/null
echo "== m9z2 (v9u + audio) vs m9u"; python -m dc.harness score m9z2 --vs m9u | grep -E 'ALL|bootstrap|title|notitle'
echo "AUDIO DONE $(date -u +%H:%M:%S)"
