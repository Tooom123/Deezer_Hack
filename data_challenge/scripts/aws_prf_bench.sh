# Machine 1 (CPU): bench in the trees of the relevance-feedback scores of the learned models, added to the
# generation-3 second pass. All of them condition the query on the top rows of the out-of-fold first pass p1c:
#   s1p5_ens, s1p10_ens   S1's transformers scored with the prefix extended by 5 / 10 pseudo-tracks
#   x_cknnp5_vote/_item   the explorer's contrastive encoders with 5 pseudo-tracks in the query tower
#   s5_t1                 S5's title re-ranker read on the rows of the "title + 1" queries
#   m_lgb_v9h3f = v9h3 + these five scores (score, rank, gap) -> run m9h3f, compared with m9h3
set -e
S="dev dev_uniform holdout test"
T="--objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000"
export LGB_THREADS=44 DC_PROCS=40 V9_RAW="px tk stc prfc" V9_DST=v9h3f
export NN_NAMES="nnp1 ease_l3000 ease_l300 x_cknn_ens8_vote x_cknn_ens8_item s1_ens8 s1p5_ens s1p10_ens x_cknnp5_vote x_cknnp5_item s5_t1"
python -m dc.feats9 rr_train $S
python -m dc.rerank m_lgb_v9h3f --ver v9h3f $T --predict $S | grep --line-buffered -E 'train:|best iteration|gain'
python -m dc.compose_run m9h3f m_lgb_v9h3f ref_v0 title_only --sets $S > /dev/null
echo "== m9h3f (v9h3 + relevance-feedback scores) vs m9h3"; python -m dc.harness score m9h3f --vs m9h3 | grep -E 'ALL|bootstrap|title|rand'
echo "PRF BENCH DONE $(date -u +%H:%M:%S)"
