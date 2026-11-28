# Machine 1 (CPU), after the second-pass job (which gives m9s = v9p + st, all 500 rows): the other blocks and the
# variants asked by the directive, each against m9p (first pass, v9p).
#   m9w   = v9p + st + prf + tk, all rows          m9w200 = same features, second pass trained on the first pass's
#   top 200 (the rest keeps the first-pass order)   m9t = v9p + tk alone
set -e
S="dev dev_uniform holdout test"
T="--objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000"
until grep -q -E 'STACK DONE|stack exit [1-9]' /data/logs/stack.log; do sleep 10; done
export LGB_THREADS=40 NN_NAMES="nnp1 ease_l3000 ease_l300"
cmp() { python -m dc.compose_run $1 $2 ref_v0 title_only --sets $S > /dev/null; echo "== $1 vs $3"; python -m dc.harness score $1 --vs $3 | grep -E 'ALL|bootstrap'; }
[ -f ../data/extra/st/test.npy ] && DC_PROCS=40 ST_P1=p1/lr python -m dc.stack_prf rr_train $S
if [ -f ../data/extra/prf/test.npy ]; then
  export V9_RAW="px st prf tk"
  V9_DST=v9w python -m dc.feats9 rr_train $S
  python -m dc.rerank m_lgb_v9w --ver v9w $T --predict $S | grep --line-buffered -E 'best iteration|gain'
  cmp m9w m_lgb_v9w m9p; cmp m9w m_lgb_v9w m9s
  python -m dc.rerank m_lgb_v9w200 --ver v9w $T --rank-col st_rank --max-rank 200 --predict $S | grep --line-buffered -E 'best iteration'
  cmp m9w200 m_lgb_v9w200 m9w
fi
export V9_RAW="px tk"
V9_DST=v9t python -m dc.feats9 rr_train $S
python -m dc.rerank m_lgb_v9t --ver v9t $T --predict $S | grep --line-buffered -E 'best iteration|gain'
cmp m9t m_lgb_v9t m9p
echo "TKTEST DONE $(date -u +%H:%M:%S)"
