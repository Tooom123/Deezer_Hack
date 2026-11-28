# Machine 1 (CPU): second pass with list-context features (dc/stack_feats.py), first pass = v9p lambdarank
# (out of fold on rr_train). v9s = v9p + block st; LightGBM compared with m9p on dev.
set -e
S="dev dev_uniform holdout test"
until grep -q 'OOF LR DONE' /data/logs/oof.log; do sleep 10; done
# the binary out-of-fold pass that follows in the `oof` job would take the CPU for 30 min: stop it, run it later if needed
for P in $(pgrep -f 'jobs/oof\.'); do pkill -P $P || true; kill $P || true; done
pkill -f 'oof_v9p_bin' || true
for i in 1 2 3 4 5 6; do rsync -a relay:/vol/out/work.npy ../data/meta/work.npy && break; sleep 10; done
ls -la ../data/meta/work.npy ../data/p1/lr/
DC_PROCS=44 ST_P1=p1/lr ST_NAME=st python -m dc.stack_feats rr_train $S
export LGB_THREADS=44 NN_NAMES="nnp1 ease_l3000 ease_l300" V9_DST=v9s V9_RAW="px st"
python -m dc.feats9 rr_train $S
python -m dc.rerank m_lgb_v9s --ver v9s --objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000 --predict $S | grep --line-buffered -E 'train:|best iteration|gain'
python -m dc.compose_run m9s m_lgb_v9s ref_v0 title_only --sets $S > /dev/null
echo "== m9s (second pass) vs m9p (first pass)"
python -m dc.harness score m9s --vs m9p | grep -E 'ALL|bootstrap|title|notitle'
echo "STACK DONE $(date -u +%H:%M:%S)"
