# Machine 2 (light, 4 processes at most: generation 4's out-of-fold pass has the CPU): leak-free pseudo first pass
# on the rows of the 1,000-candidate tree (dc/p1x.py: rank average of s1_ens18 x2 and the 12 contrastive encoders),
# so that S2 can train a first family of networks there without waiting for the out-of-fold LightGBM pass.
# Scored alone on dev against the LightGBM first pass of generation 4 (m9g4) to know what the selection is worth.
set -e
T1=/data/Deezer_Hack; T2=/data/t2/Deezer_Hack
cp $T1/data_challenge/dc/p1x.py $T2/data_challenge/dc/
cd $T2/data_challenge; export PYTHONPATH=$PWD DC_PROCS=4 OMP_NUM_THREADS=4
S="dev dev_uniform holdout test"
P1X_OUT=p1x_t2 python -m dc.p1x rr_train $S
mkdir -p ../data/p1x; rm -rf ../data/p1x/lr; mv ../data/p1x_t2/lr ../data/p1x/lr
python -m dc.ens ens_p1x_t2 --ver v8 --models p1x_t2:1 --sets $S > /dev/null
python -m dc.compose_run p1x_t2 ens_p1x_t2 ref_v0 title_only --sets $S > /dev/null
echo "== p1x_t2 (pseudo first pass, no folds) vs m9g4 (LightGBM first pass, 1,000 candidates)"; python -m dc.harness score p1x_t2 --vs m9g4 | grep -E 'ALL|bootstrap'
ls -l ../data/p1x/lr | awk 'NR>1 {print $5, $9}' | tr '\n' ' '; echo
echo "P1X READY $(date -u +%H:%M:%S)"
