# Machine 2 (CPU): generation 4, resumed after the out-of-fold first pass (p1d is written). The list-context block
# of aws2_gen4.sh was stuck: with 1,000 candidates the n x n similarities cross the BLAS threading threshold, each
# of the 36 workers started dozens of threads and the machine thrashed (load 1,100, no output in 26 min).
# Same steps here with one BLAS thread per worker. The final marker also goes to gen4.log, where S2's jobs wait.
set -e
T2=/data/t2/Deezer_Hack
for P in $(pgrep -f 'jobs/gen4\.'); do kill $P || true; done
pkill -f 'dc\.stack_feats' || true
sleep 5
cd $T2/data_challenge; export PYTHONPATH=$PWD DC_PROCS=40 LGB_THREADS=44
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1
S="dev dev_uniform holdout test"
ST_P1=p1d/lr ST_NAME=std python -m dc.stack_feats rr_train $S
echo "std done $(date -u +%H:%M:%S)"
ST_P1=p1d/lr ST_NAME=std PRF_NAME=prfd python -m dc.stack_prf rr_train $S
echo "prfd done $(date -u +%H:%M:%S)"
export NN_NAMES="nnp6 ease_l3000 ease_l300 x_cknn_ens8_vote x_cknn_ens8_item s1_ens12" V9_RAW="px tk std prfd" V9_DST=v9h4_build
rm -rf ../data/feats/v9h4_build
python -m dc.feats9 rr_train $S
mv ../data/feats/v9h4_build ../data/feats/v9h4
echo "GEN4 READY $(date -u +%H:%M:%S)" | tee -a /data/logs/gen4.log
