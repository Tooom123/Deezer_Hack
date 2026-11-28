# Machine 1 (CPU), after the second-pass job: the word-level title block alone (v9t = v9p + tk, against m9p), then
# everything together (v9u = v9p + st + tk, against m9p), and the blends for the next slot.
set -e
S="dev dev_uniform holdout test"
T="--objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000"
until grep -q -E 'STACK DONE|stack exit [1-9]' /data/logs/stack.log; do sleep 10; done
export LGB_THREADS=44 NN_NAMES="nnp1 ease_l3000 ease_l300"
V9_DST=v9t V9_RAW="px tk" python -m dc.feats9 rr_train $S
V9_RAW="px tk" python -m dc.rerank m_lgb_v9t --ver v9t $T --predict $S | grep --line-buffered -E 'best iteration|gain'
python -m dc.compose_run m9t m_lgb_v9t ref_v0 title_only --sets $S > /dev/null
echo "== m9t (v9p + title words) vs m9p"; python -m dc.harness score m9t --vs m9p | grep -E 'ALL|bootstrap|title|notitle'
if [ -f ../data/extra/st/test.npy ]; then
  V9_DST=v9u V9_RAW="px st tk" python -m dc.feats9 rr_train $S
  V9_RAW="px st tk" python -m dc.rerank m_lgb_v9u --ver v9u $T --predict $S | grep --line-buffered -E 'best iteration|gain'
  python -m dc.compose_run m9u m_lgb_v9u ref_v0 title_only --sets $S > /dev/null
  echo "== m9u (v9p + second pass + title words) vs m9p"; python -m dc.harness score m9u --vs m9p | grep -E 'ALL|bootstrap|title|notitle'
fi
echo "TKTEST DONE $(date -u +%H:%M:%S)"
