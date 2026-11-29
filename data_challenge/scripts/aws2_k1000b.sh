# Machine 2 (CPU): the full second-pass chain inside the 1,000-candidate tree (/data/t2), since top 1,000 beats top 500
# by +0.0008 on dev. First pass = m_k1000 (v9k, 331 rounds); out-of-fold scores of rr_train in 5 folds; list-context
# and feedback blocks; second pass m_k1000w, compared with the first pass on dev.
set -e
T1=/data/Deezer_Hack; T2=/data/t2/Deezer_Hack
cp -r $T1/data_challenge/dc $T2/data_challenge/
[ -f $T1/data/meta/work.npy ] || rsync -a relay:/vol/out/work.npy $T1/data/meta/work.npy
cd $T2/data_challenge; export PYTHONPATH=$PWD DC_PROCS=36 LGB_THREADS=44
S="dev dev_uniform holdout test"
export NN_NAMES="nnp6 ease_l3000 ease_l300" V9_RAW="px px2"
echo "=== oof $(date -u +%H:%M:%S)"
python -m dc.rerank oof_k1000 --ver v9k --objective lambdarank --oof 5 --oof-rounds 330
mkdir -p ../data/p1/lr
cp ../data/preds/oof_k1000/rr_train.npy ../data/p1/lr/
for X in $S; do cp ../data/preds/m_k1000/$X.npy ../data/p1/lr/; done
echo "=== st $(date -u +%H:%M:%S)"
ST_P1=p1/lr python -m dc.stack_feats rr_train $S
ST_P1=p1/lr python -m dc.stack_prf rr_train $S
export V9_RAW="px px2 st prf" V9_DST=v9kw
python -m dc.feats9 rr_train $S
echo "=== train $(date -u +%H:%M:%S)"
python -m dc.rerank m_k1000w --ver v9kw --objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000 --predict $S | grep --line-buffered -E 'train:|best iteration|gain'
python -m dc.compose_run c_m_k1000w m_k1000w ref_v0 title_only --sets $S > /dev/null
echo "== second pass on 1,000 candidates vs first pass on 1,000 candidates"
python -m dc.harness score c_m_k1000w --vs c_m_k1000 | grep -E 'ALL|bootstrap'
rsync -a ../data/runs/c_m_k1000w ../data/runs/c_m_k1000 ../data/runs/c_m_k500 relay:/vol/out/aws/runs/
echo "K1000B DONE $(date -u +%H:%M:%S)"
