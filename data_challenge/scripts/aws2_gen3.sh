# Machine 2 (CPU): generation 3 of the stack, in the 500-candidate tree, with the larger ensembles: the explorer's
# 8 contrastive encoders (x_cknn_ens8_*) and S1's 8-model scorer (s1_ens8) instead of x_cknn_* and s1_ens.
# Stops the 1,000-candidate chain (S3): its gain (+0.0008 in the trees) would need every new scorer and the S2
# networks rebuilt on other rows, for a blend that the networks now dominate; the CPU is better spent here.
#   first pass v9g3 -> m_lgb_v9g3, out of fold -> p1c ; blocks stc / prfc ; second pass v9h3 -> m_lgb_v9h3
#   everything machine 1 needs goes to the hub under /out/aws/gen3/
set -e
for P in $(pgrep -f 'jobs/k1000b\.'); do pkill -P $P || true; kill $P || true; done
pkill -f 'oof_k1000' || true
S="dev dev_uniform holdout test"
T="--objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000"
for i in 1 2 3 4; do rsync -a relay:/vol/explore/nn/x_cknn_ens8_vote relay:/vol/explore/nn/x_cknn_ens8_item ../data/nn/ && break; sleep 15; done
ls ../data/nn/s1_ens8/ ../data/nn/x_cknn_ens8_vote/ | tr '\n' ' '; echo
[ -f ../data/meta/work.npy ] || rsync -a relay:/vol/out/work.npy ../data/meta/work.npy
[ -f ../data/extra/tk/test.npy ] || DC_PROCS=30 python -m dc.title_tok dev rr_train dev_uniform holdout test
export LGB_THREADS=40 DC_PROCS=36 NN_NAMES="nnp1 ease_l3000 ease_l300 x_cknn_ens8_vote x_cknn_ens8_item s1_ens8"
export V9_RAW="px tk" V9_DST=v9g3
python -m dc.feats9 rr_train $S
python -m dc.rerank m_lgb_v9g3 --ver v9g3 $T --predict $S | grep --line-buffered -E 'train:|best iteration|gain'
python -m dc.compose_run m9g3 m_lgb_v9g3 ref_v0 title_only --sets $S > /dev/null
echo "== m9g3 (generation 3 first pass) vs m9p"; python -m dc.harness score m9g3 --vs m9p | grep -E 'ALL|bootstrap'
R=$(python -c "import json; print(json.load(open('../data/models/m_lgb_v9g3.json'))['best_iteration'])")
python -m dc.rerank oof_v9g3 --ver v9g3 --objective lambdarank --oof 5 --oof-rounds $R
mkdir -p ../data/p1c/lr
cp ../data/preds/oof_v9g3/rr_train.npy ../data/p1c/lr/
for X in $S; do cp ../data/preds/m_lgb_v9g3/$X.npy ../data/p1c/lr/; done
ssh relay 'mkdir -p /vol/out/aws/gen3/extra /vol/out/aws/gen3/preds /vol/out/aws/gen3/runs'
rsync -a ../data/p1c relay:/vol/out/aws/gen3/
rsync -a ../data/preds/m_lgb_v9g3 relay:/vol/out/aws/gen3/preds/
echo "GEN3 P1 DONE $(date -u +%H:%M:%S)"
ST_P1=p1c/lr ST_NAME=stc python -m dc.stack_feats rr_train $S
ST_P1=p1c/lr ST_NAME=stc PRF_NAME=prfc python -m dc.stack_prf rr_train $S
rsync -a ../data/extra/stc ../data/extra/prfc relay:/vol/out/aws/gen3/extra/
export V9_RAW="px tk stc prfc" V9_DST=v9h3
python -m dc.feats9 rr_train $S
python -m dc.rerank m_lgb_v9h3 --ver v9h3 $T --predict $S | grep --line-buffered -E 'train:|best iteration|gain'
python -m dc.compose_run m9h3 m_lgb_v9h3 ref_v0 title_only --sets $S > /dev/null
echo "== m9h3 (generation 3 second pass) vs m9g3 (its first pass)"; python -m dc.harness score m9h3 --vs m9g3 | grep -E 'ALL|bootstrap'
rsync -a ../data/preds/m_lgb_v9h3 relay:/vol/out/aws/gen3/preds/
rsync -a ../data/runs/m9h3 ../data/runs/m9g3 relay:/vol/out/aws/gen3/runs/
echo "GEN3 DONE $(date -u +%H:%M:%S)"
