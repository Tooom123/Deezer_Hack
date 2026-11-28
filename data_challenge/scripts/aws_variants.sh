# GPU machine (CPU), tree 1: re-ranker comparisons on the 100,000-query rr_train, all against m9p (lambdarank, single
# model, top 500, features v9p = v8 + nnp1 + EASE 3000/300 + px block).
#   A  (done) rescaled score and z-score per query: +0.0000, not significant
#   B  binary objective      C  top 300 instead of 500      D  one model per scenario
set -e
while pgrep -f 'jobs/f13.sh' > /dev/null; do sleep 5; done
S="dev dev_uniform holdout test"
T="--objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000"
export LGB_THREADS=44 NN_NAMES="nnp1 ease_l3000 ease_l300" V9_RAW=px
cmp() { python -m dc.compose_run $1 $2 ref_v0 title_only --sets $S > /dev/null; echo "== $1 vs m9p"; python -m dc.harness score $1 --vs m9p | grep -E 'ALL|bootstrap'; }

echo "=== B $(date -u +%H:%M:%S)"
python -m dc.rerank m_lgb_v9p_bin --ver v9p --objective binary --n-train 97000 --n-valid 3000 --rounds 3000 --predict $S | grep --line-buffered -E 'train:|best iteration'
cmp m9p_bin m_lgb_v9p_bin

echo "=== C $(date -u +%H:%M:%S)"
python -m dc.rerank m_lgb_v9p_r300 --ver v9p $T --max-rank 300 --predict $S | grep --line-buffered -E 'train:|best iteration'
cmp m9p_r300 m_lgb_v9p_r300

echo "=== D $(date -u +%H:%M:%S)"
for K in 1 2 3 5 4; do
  python -m dc.rerank m_lgb_v9p_s$K --ver v9p $T --train-scen $K --predict $S | grep --line-buffered -E 'train:|best iteration'
done
python -m dc.merge_preds m_lgb_v9p_ps --ver v9p --default m_lgb_v9p --scen 1:m_lgb_v9p_s1 2:m_lgb_v9p_s2 3:m_lgb_v9p_s3 4:m_lgb_v9p_s4 5:m_lgb_v9p_s5 --sets $S
python -m dc.ens ens_v9p_ps --ver v9p --models m_lgb_v9p_ps:1 --sets $S > /dev/null
cmp m9p_ps ens_v9p_ps
echo "VARIANTS DONE $(date -u +%H:%M:%S)"
