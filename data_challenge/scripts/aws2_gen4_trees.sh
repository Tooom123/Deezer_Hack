# Machine 2 (CPU, 36 threads: S2's networks train on the GPUs), 1,000-candidate tree: the tree second pass of
# generation 4 on the v9h4 matrix (first pass p1d out of fold + blocks std / prfd), as a blend component for S2.
#   m_lgb_v9h4 -> run m9h4, compared with m9g4 (its first pass) and written per row in preds/m_lgb_v9h4
set -e
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD
S="dev dev_uniform holdout test"
T="--objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000"
export LGB_THREADS=36 DC_PROCS=30 NN_NAMES="nnp6 ease_l3000 ease_l300 x_cknn_ens8_vote x_cknn_ens8_item s1_ens12" V9_RAW="px tk std prfd"
python -m dc.rerank m_lgb_v9h4 --ver v9h4 $T --predict $S | grep --line-buffered -E 'train:|best iteration|gain'
python -m dc.compose_run m9h4 m_lgb_v9h4 ref_v0 title_only --sets $S > /dev/null
echo "== m9h4 (generation 4 second pass, 1,000 candidates) vs m9g4 (its first pass)"; python -m dc.harness score m9h4 --vs m9g4 | grep -E 'ALL|bootstrap'
echo "GEN4 TREES DONE $(date -u +%H:%M:%S)"
