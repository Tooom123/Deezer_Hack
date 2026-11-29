# Machine 1 (CPU, 36 threads: the GPUs train S2's networks): the tree second pass of generation 3 on the v9h3 matrix
# built by aws_gen3_m1.sh, then the bench of the scout's Mult-VAE score (nn/scv) added to it.
#   m_lgb_v9h3 -> run m9h3, compared with m9h (generation 2 second pass)
#   m_lgb_v9h3s = v9h3 + scv (score, rank, gap) -> run m9h3s, compared with m9h3
set -e
S="dev dev_uniform holdout test"
T="--objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000"
export LGB_THREADS=36 DC_PROCS=30 NN_NAMES="nnp1 ease_l3000 ease_l300 x_cknn_ens8_vote x_cknn_ens8_item s1_ens8" V9_RAW="px tk stc prfc"
until [ -f ../data/feats/v9h3/test.keys.npz ] && [ ! -d ../data/feats/v9h3_build ]; do sleep 20; done; sleep 10
python -m dc.rerank m_lgb_v9h3 --ver v9h3 $T --predict $S | grep --line-buffered -E 'train:|best iteration|gain'
python -m dc.compose_run m9h3 m_lgb_v9h3 ref_v0 title_only --sets $S > /dev/null
echo "== m9h3 (generation 3 second pass) vs m9h (generation 2 second pass)"; python -m dc.harness score m9h3 --vs m9h | grep -E 'ALL|bootstrap'
echo "GEN3 TREES DONE $(date -u +%H:%M:%S)"
until [ -f ../data/nn/scv/test.npy ]; do sleep 20; done; sleep 10
export NN_NAMES="$NN_NAMES scv" V9_DST=v9h3s
python -m dc.feats9 rr_train $S
python -m dc.rerank m_lgb_v9h3s --ver v9h3s $T --predict $S | grep --line-buffered -E 'train:|best iteration|gain'
python -m dc.compose_run m9h3s m_lgb_v9h3s ref_v0 title_only --sets $S > /dev/null
echo "== m9h3s (v9h3 + Mult-VAE score) vs m9h3"; python -m dc.harness score m9h3s --vs m9h3 | grep -E 'ALL|bootstrap|title|notitle'
echo "SCV BENCH DONE $(date -u +%H:%M:%S)"
