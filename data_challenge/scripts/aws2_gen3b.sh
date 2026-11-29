# Machine 2 (CPU): generation 3, resumed after the first pass. aws2_gen3.sh stopped at 02:29 UTC on its second push
# to the hub (the directory it had just created disappeared during a reload of the volume; p1c had arrived whole).
# Pushes now create their destination and retry; nothing is recomputed.
set -e
S="dev dev_uniform holdout test"
T="--objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000"
push() { D=$1; shift; for i in 1 2 3 4 5 6; do ssh -o ConnectTimeout=10 relay "mkdir -p $D" && rsync -a "$@" relay:$D/ && return 0; sleep 20; done; echo "push to $D failed"; return 0; }
push /vol/out/aws/gen3/preds ../data/preds/m_lgb_v9g3
echo "GEN3 P1 DONE $(date -u +%H:%M:%S)"
export LGB_THREADS=40 DC_PROCS=36 NN_NAMES="nnp1 ease_l3000 ease_l300 x_cknn_ens8_vote x_cknn_ens8_item s1_ens8"
ST_P1=p1c/lr ST_NAME=stc python -m dc.stack_feats rr_train $S
ST_P1=p1c/lr ST_NAME=stc PRF_NAME=prfc python -m dc.stack_prf rr_train $S
export V9_RAW="px tk stc prfc" V9_DST=v9h3
python -m dc.feats9 rr_train $S
python -m dc.rerank m_lgb_v9h3 --ver v9h3 $T --predict $S | grep --line-buffered -E 'train:|best iteration|gain'
python -m dc.compose_run m9h3 m_lgb_v9h3 ref_v0 title_only --sets $S > /dev/null
echo "== m9h3 (generation 3 second pass) vs m9g3 (its first pass)"; python -m dc.harness score m9h3 --vs m9g3 | grep -E 'ALL|bootstrap'
push /vol/out/aws/gen3/preds ../data/preds/m_lgb_v9h3
push /vol/out/aws/gen3/runs ../data/runs/m9h3 ../data/runs/m9g3
echo "GEN3 DONE $(date -u +%H:%M:%S)"
