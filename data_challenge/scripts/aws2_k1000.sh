# Machine 2 (CPU, then GPU 1): a second tree with the top 1,000 candidates of the neighbourhood instead of 500
# (top 300 loses 0.0026 against 500, so more candidates may pay). /data/t2 shares base, cache, val, meta, cands, runs,
# preds, models with tree 1 and has its own feats / nn / extra (row-aligned files).
set -e
T1=/data/Deezer_Hack; T2=/data/t2/Deezer_Hack
mkdir -p $T2/data/feats $T2/data/nn $T2/data/extra
rm -rf $T2/data_challenge; cp -r $T1/data_challenge $T2/data_challenge
for P in base cache val meta cands runs preds models; do [ -e $T2/data/$P ] || ln -s $T1/data/$P $T2/data/$P; done
cd $T2/data_challenge; export PYTHONPATH=$PWD DC_PROCS=40 N_CAND=1000
S="rr_train dev dev_uniform holdout test"
step() { echo "=== $1 $(date -u +%H:%M:%S)"; }
step v1; python -m dc.feats $S
step v2; python -m dc.feats2 $S
step v4; SRC=v2 DST=v3 python -m dc.feats3 $S; SRC=v3 DST=v4 python -m dc.feats3 $S
step v5; python -m dc.feats5 $S
step v6; python -m dc.feats6 $S
step v8; python -m dc.feats8 $S
rm -f ../data/feats/v[1-6]/rr_train.X.npy
step px; python -m dc.pairx $S; python -m dc.pairx2 $S
step ease; CUDA_VISIBLE_DEVICES=1 EASE_N=70000 EASE_LAMBDAS="3000 300" EASE_TOP=10 python -m dc.ease
step nn; while [ ! -f /data/logs/nnp6.done ]; do sleep 15; done
CUDA_VISIBLE_DEVICES=1 NN_NAME=nnp6 NN_LOAD=1 NN_RETR=0 NN_MINF=3 python -m dc.nn_prefix
export NN_NAMES="nnp6 ease_l3000 ease_l300" V9_DST=v9k V9_RAW="px px2" LGB_THREADS=44
step v9k; python -m dc.feats9 $S
P="dev dev_uniform holdout test"
T="--objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000"
step train1000; python -m dc.rerank m_k1000 --ver v9k $T --predict $P | grep --line-buffered -E 'train:|best iteration|gain'
step train500; python -m dc.rerank m_k500 --ver v9k $T --max-rank 500 --predict $P | grep --line-buffered -E 'train:|best iteration'
for R in m_k1000 m_k500; do python -m dc.compose_run c_$R $R ref_v0 title_only --sets $P > /dev/null; done
echo "== top 1000 vs top 500 (same tree, same features)"
python -m dc.harness score c_m_k1000 --vs c_m_k500 | grep -E 'ALL|bootstrap|title|notitle'
echo "K1000 DONE $(date -u +%H:%M:%S)"
