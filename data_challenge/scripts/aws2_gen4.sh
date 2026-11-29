# Machine 2 (CPU): generation 4 = generation 3 inside the 1,000-candidate tree (/data/t2), which beat the 500-candidate
# tree by +0.0008 with the first-pass features. Scorers on these rows: nnp6, EASE, the 8 contrastive encoders
# (x_cknn_ens8_*, job cknn8_t2) and S1's 12-model scorer (s1_ens12, rescored here by S1).
#   first pass v9g4 -> m_lgb_v9g4, compared with m9g3 (same first pass on 500 candidates) ; out of fold -> p1d
#   blocks std / prfd ; matrix v9h4 for the S2 networks (trained on this machine, top 256 of p1d)
# The tree second pass of generation 3 moves to machine 1 (aws_gen3_trees.sh): its job here is stopped.
set -e
T1=/data/Deezer_Hack; T2=/data/t2/Deezer_Hack
for P in $(pgrep -f 'jobs/gen3b\.'); do pkill -P $P || true; kill $P || true; done
pkill -f 'm_lgb_v9h3' || true
cp -r $T1/data_challenge/dc $T2/data_challenge/
cd $T2/data_challenge; export PYTHONPATH=$PWD DC_PROCS=36 LGB_THREADS=44
S="dev dev_uniform holdout test"
T="--objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000"
[ -f ../data/extra/tk/test.npy ] || DC_PROCS=30 python -m dc.title_tok dev rr_train dev_uniform holdout test
echo "tk done $(date -u +%H:%M:%S)"
until grep -q 'CKNN8 T2 DONE' /data/logs/cknn8_t2.log; do sleep 20; done
ls ../data/nn/ | tr '\n' ' '; echo
export NN_NAMES="nnp6 ease_l3000 ease_l300 x_cknn_ens8_vote x_cknn_ens8_item s1_ens12" V9_RAW="px tk" V9_DST=v9g4
python -m dc.feats9 rr_train $S
echo "v9g4 done $(date -u +%H:%M:%S)"
python -m dc.rerank m_lgb_v9g4 --ver v9g4 $T --predict $S | grep --line-buffered -E 'train:|best iteration|gain'
python -m dc.compose_run m9g4 m_lgb_v9g4 ref_v0 title_only --sets $S > /dev/null
echo "== m9g4 (first pass, 1,000 candidates) vs m9g3 (first pass, 500 candidates)"; python -m dc.harness score m9g4 --vs m9g3 | grep -E 'ALL|bootstrap'
R=$(python -c "import json; print(json.load(open('../data/models/m_lgb_v9g4.json'))['best_iteration'])")
python -m dc.rerank oof_v9g4 --ver v9g4 --objective lambdarank --oof 5 --oof-rounds $R
mkdir -p ../data/p1d/lr
cp ../data/preds/oof_v9g4/rr_train.npy ../data/p1d/lr/
for X in $S; do cp ../data/preds/m_lgb_v9g4/$X.npy ../data/p1d/lr/; done
echo "GEN4 P1 DONE $(date -u +%H:%M:%S)"
ST_P1=p1d/lr ST_NAME=std python -m dc.stack_feats rr_train $S
ST_P1=p1d/lr ST_NAME=std PRF_NAME=prfd python -m dc.stack_prf rr_train $S
export V9_RAW="px tk std prfd" V9_DST=v9h4_build
rm -rf ../data/feats/v9h4_build
python -m dc.feats9 rr_train $S
mv ../data/feats/v9h4_build ../data/feats/v9h4
echo "GEN4 READY $(date -u +%H:%M:%S)"
