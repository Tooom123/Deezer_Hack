# GPU machine (CPU), tree 1: extra pair features (dc/pairx.py: P(candidate | visible track), title conditioned on the
# visible tracks; already computed for every set), features v9p = v9a's scorers + block px, LightGBM, compared with m9a.
# Runs beside the `variants` job (24 threads each).
set -e
export DC_PROCS=22 LGB_THREADS=24
S="dev dev_uniform holdout test"
[ -f ../data/extra/px/test.npy ] || python -m dc.pairx dev rr_train dev_uniform holdout test
export NN_NAMES="nnp1 ease_l3000 ease_l300" V9_DST=v9p V9_RAW=px
python -m dc.feats9 rr_train $S
python -m dc.rerank m_lgb_v9p --ver v9p --objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000 --predict $S | grep -E 'train:|best iteration|gain'
python -m dc.compose_run m9p m_lgb_v9p ref_v0 title_only --sets $S > /dev/null
echo "== m9p vs m9a"
python -m dc.harness score m9p --vs m9a | grep -E 'ALL|bootstrap|title|notitle'
echo "PX DONE $(date -u +%H:%M:%S)"
