# GPU machine (CPU), tree 1: second block of pair features (dc/pairx2.py: "candidate after the visible track",
# length- and favourites-weighted co-occurrence, refined and looser title conditioning), then
# v9q = v9p + px2, LightGBM, compared with m9p. Waits for the `variants` queue to leave the CPU for the training.
set -e
S="dev dev_uniform holdout test"
DC_PROCS=16 python -m dc.pairx2 dev rr_train dev_uniform holdout test
while pgrep -f 'jobs/variants.sh' > /dev/null; do sleep 10; done
export LGB_THREADS=44 NN_NAMES="nnp1 ease_l3000 ease_l300" V9_DST=v9q V9_RAW="px px2"
python -m dc.feats9 rr_train $S
python -m dc.rerank m_lgb_v9q --ver v9q --objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000 --predict $S | grep --line-buffered -E 'train:|best iteration|gain'
python -m dc.compose_run m9q m_lgb_v9q ref_v0 title_only --sets $S > /dev/null
echo "== m9q vs m9p"
python -m dc.harness score m9q --vs m9p | grep -E 'ALL|bootstrap|title|notitle'
echo "PX2 DONE $(date -u +%H:%M:%S)"
