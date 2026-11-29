# Machine 1 (CPU): the explorer's contrastive playlist neighbourhood (x_cknn_vote, x_cknn_item: one score per v8 row,
# from /explore/nn on the hub) added to the second pass: v9y = v9w + these two scorers. Against m9w on dev, then the
# blends with the S2 listwise network against the current best run f16w2.
set -e
S="dev dev_uniform holdout test"
for i in 1 2 3 4 5 6; do rsync -a relay:/vol/explore/nn/x_cknn_vote relay:/vol/explore/nn/x_cknn_item ../data/nn/ && break; sleep 15; done
ls -la ../data/nn/x_cknn_vote/ | tail -5
export LGB_THREADS=40 NN_NAMES="nnp1 ease_l3000 ease_l300 x_cknn_vote x_cknn_item" V9_RAW="px st prf tk" V9_DST=v9y
python -m dc.feats9 rr_train $S
python -m dc.rerank m_lgb_v9y --ver v9y --objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000 --predict $S | grep --line-buffered -E 'train:|best iteration|gain'
python -m dc.compose_run m9y m_lgb_v9y ref_v0 title_only --sets $S > /dev/null
echo "== m9y (v9w + contrastive neighbourhood) vs m9w"; python -m dc.harness score m9y --vs m9w | grep -E 'ALL|bootstrap|title|notitle'
NN="${NNLIST:-s2_v2b:1 s2_v2b_s1:1 s2_v2b_s2:1 s2_v2b_s3:1}"
for W in 2 3; do
  python -m dc.ens ens_f17w$W --ver v8 --models $NN m_lgb_v9y:$W --sets $S > /dev/null
  python -m dc.compose_run f17w$W ens_f17w$W tb_v0 title_only --sets $S > /dev/null
  echo "== f17w$W (network + m_lgb_v9y x$W) vs f16w2"; python -m dc.harness score f17w$W --vs f16w2 | grep -E 'ALL|bootstrap'
done
rsync -a ../data/runs/f17w2 ../data/runs/f17w3 ../data/runs/m9y relay:/vol/out/aws/runs/
echo "CKNN DONE $(date -u +%H:%M:%S)"
