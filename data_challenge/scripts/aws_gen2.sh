# Machine 1 (CPU): generation 2 of the stack. The first pass now includes the new scorers (contrastive neighbourhood
# x_cknn_*, S1's s1_ens), so the list-context blocks and the listwise networks start from a better ranking.
#   first pass  v9g = v8 + nnp1, ease, x_cknn_vote, x_cknn_item, s1_ens (score, rank, gap) + px + tk   -> m_lgb_v9g
#   out of fold in 5 folds (same rounds as the full model) -> data/p1b/lr/<set>.npy
#   blocks stb (list context) and prfb (feedback) built on p1b
#   second pass v9h = v9g + stb + prfb -> m_lgb_v9h, compared with m9u (generation 1 second pass with s1_ens)
set -e
S="dev dev_uniform holdout test"
T="--objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000"
export LGB_THREADS=40 DC_PROCS=36 NN_NAMES="nnp1 ease_l3000 ease_l300 x_cknn_vote x_cknn_item s1_ens"
export V9_RAW="px tk" V9_DST=v9g
python -m dc.feats9 rr_train $S
python -m dc.rerank m_lgb_v9g --ver v9g $T --predict $S | grep --line-buffered -E 'train:|best iteration|gain'
python -m dc.compose_run m9g m_lgb_v9g ref_v0 title_only --sets $S > /dev/null
echo "== m9g (new first pass) vs m9p (old first pass)"; python -m dc.harness score m9g --vs m9p | grep -E 'ALL|bootstrap'
R=$(python -c "import json; print(json.load(open('../data/models/m_lgb_v9g.json'))['best_iteration'])")
python -m dc.rerank oof_v9g --ver v9g --objective lambdarank --oof 5 --oof-rounds $R
mkdir -p ../data/p1b/lr
cp ../data/preds/oof_v9g/rr_train.npy ../data/p1b/lr/
for X in $S; do cp ../data/preds/m_lgb_v9g/$X.npy ../data/p1b/lr/; done
echo "GEN2 P1 DONE $(date -u +%H:%M:%S)"
ST_P1=p1b/lr ST_NAME=stb python -m dc.stack_feats rr_train $S
ST_P1=p1b/lr ST_NAME=stb PRF_NAME=prfb python -m dc.stack_prf rr_train $S
export V9_RAW="px tk stb prfb" V9_DST=v9h
python -m dc.feats9 rr_train $S
python -m dc.rerank m_lgb_v9h --ver v9h $T --predict $S | grep --line-buffered -E 'train:|best iteration|gain'
python -m dc.compose_run m9h m_lgb_v9h ref_v0 title_only --sets $S > /dev/null
echo "== m9h (generation 2 second pass) vs m9u (generation 1 second pass + s1_ens)"; python -m dc.harness score m9h --vs m9u | grep -E 'ALL|bootstrap|title|notitle'
echo "GEN2 DONE $(date -u +%H:%M:%S)"
