# GPU machine (CPU), tree 1, after dev_drop: re-ranker comparisons on the 100,000-query rr_train, all against m9a
# (lambdarank, single model, top 500, features v9a = v8 + nnp1 + EASE 3000/300 with score/rank/gap).
#   A  v9z   same scorers + rescaled score and z-score per query, + z-score of the generator scores of v8
#   B  binary objective on v9a
#   C  top 300 instead of 500 on v9a
#   D  one model per scenario on v9a
set -e
while pgrep -f 'jobs/devdrop.sh' > /dev/null; do sleep 10; done
S="dev dev_uniform holdout test"
T="--objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000"
export LGB_THREADS=24
cmp() { python -m dc.compose_run $1 $2 ref_v0 title_only --sets $S > /dev/null; echo "== $1 vs m9a"; python -m dc.harness score $1 --vs m9a | grep -E 'ALL|bootstrap'; }

echo "=== A $(date -u +%H:%M:%S)"
( export NN_NAMES="nnp1 ease_l3000" V9_DST=v9z V9_COLS="score rank gap rel z" V9_ZOF="knn_score pf_score pf_after_w ii_sum title_cnt"
  python -m dc.feats9 rr_train $S
  python -m dc.rerank m_lgb_v9z --ver v9z $T --predict $S | grep -E 'train:|best iteration|gain' )
cmp m9z m_lgb_v9z

export NN_NAMES="nnp1 ease_l3000 ease_l300"
echo "=== B $(date -u +%H:%M:%S)"
python -m dc.rerank m_lgb_v9a_bin --ver v9a --objective binary --n-train 97000 --n-valid 3000 --rounds 3000 --predict $S | grep -E 'train:|best iteration'
cmp m9a_bin m_lgb_v9a_bin

echo "=== C $(date -u +%H:%M:%S)"
python -m dc.rerank m_lgb_v9a_r300 --ver v9a $T --max-rank 300 --predict $S | grep -E 'train:|best iteration'
cmp m9a_r300 m_lgb_v9a_r300

echo "=== D $(date -u +%H:%M:%S)"
for K in 1 2 3 4 5; do
  python -m dc.rerank m_lgb_v9a_s$K --ver v9a $T --train-scen $K --predict $S | grep -E 'train:|best iteration'
done
python -m dc.merge_preds m_lgb_v9a_ps --ver v9a --default m_lgb_v9a --scen 1:m_lgb_v9a_s1 2:m_lgb_v9a_s2 3:m_lgb_v9a_s3 4:m_lgb_v9a_s4 5:m_lgb_v9a_s5 --sets $S
python -m dc.ens ens_ps --ver v9a --models m_lgb_v9a_ps:1 --sets $S > /dev/null
cmp m9a_ps ens_ps
echo "VARIANTS DONE $(date -u +%H:%M:%S)"
