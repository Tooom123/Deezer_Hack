# Machine 1 (CPU): second pass with list-context features (dc/stack_feats.py), first pass = v9p lambdarank
# (out of fold on rr_train, data/p1/lr). v9s = v9p + block st; LightGBM compared with m9p on dev. Then the feedback
# block (dc/stack_prf.py) and the cumulation v9w = v9p + st + prf + tk, on all rows and on the first pass's top 200.
set -e
S="dev dev_uniform holdout test"
T="--objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000"
[ -f ../data/meta/work.npy ] || rsync -a relay:/vol/out/work.npy ../data/meta/work.npy
ls ../data/p1/lr/ | tr '\n' ' '; echo
DC_PROCS=40 ST_P1=p1/lr ST_NAME=st python -m dc.stack_feats rr_train $S
export LGB_THREADS=40 NN_NAMES="nnp1 ease_l3000 ease_l300"
cmp() { python -m dc.compose_run $1 $2 ref_v0 title_only --sets $S > /dev/null; echo "== $1 vs $3"; python -m dc.harness score $1 --vs $3 | grep -E 'ALL|bootstrap'; }
export V9_RAW="px st"
V9_DST=v9s python -m dc.feats9 rr_train $S
python -m dc.rerank m_lgb_v9s --ver v9s $T --predict $S | grep --line-buffered -E 'train:|best iteration|gain'
cmp m9s m_lgb_v9s m9p
echo "STACK2 ST DONE $(date -u +%H:%M:%S)"
DC_PROCS=40 ST_P1=p1/lr python -m dc.stack_prf rr_train $S
export V9_RAW="px st prf tk"
V9_DST=v9w python -m dc.feats9 rr_train $S
python -m dc.rerank m_lgb_v9w --ver v9w $T --predict $S | grep --line-buffered -E 'best iteration|gain'
cmp m9w m_lgb_v9w m9p; cmp m9w m_lgb_v9w m9s
python -m dc.rerank m_lgb_v9w200 --ver v9w $T --rank-col st_rank --max-rank 200 --predict $S | grep --line-buffered -E 'best iteration'
cmp m9w200 m_lgb_v9w200 m9w
echo "STACK2 DONE $(date -u +%H:%M:%S)"
