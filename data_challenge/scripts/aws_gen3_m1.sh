# Machine 1 (CPU): bring generation 3 here for the S2 networks. Machine 2 trains the first pass (aws2_gen3.sh) and
# sends p1c (its out-of-fold scores) to the hub. The list-context blocks and the v9h3 matrix are rebuilt here from
# p1c instead of being copied (5 GB), so only ~1.3 GB of per-row scores cross the hub.
# The matrix is built under another name and renamed at the end: S2's jobs start as soon as feats/v9h3 exists.
set -e
S="dev dev_uniform holdout test"
get() { for i in 1 2 3 4 5; do rsync -a "$@" && return 0; sleep 20; done; return 1; }
get relay:/vol/explore/nn/x_cknn_ens8_vote relay:/vol/explore/nn/x_cknn_ens8_item relay:/vol/out/aws/nn/s1_ens8 relay:/vol/out/aws/nn/s1_ens12 ../data/nn/
echo "scores here $(date -u +%H:%M:%S)"
until ssh -o ConnectTimeout=10 relay test -f /vol/out/aws/gen3/p1c/lr/test.npy; do sleep 20; done; sleep 10
get relay:/vol/out/aws/gen3/p1c ../data/
ls -l ../data/p1c/lr | awk 'NR>1 {print $5, $9}' | tr '\n' ' '; echo
echo "GEN3 M1 P1C HERE $(date -u +%H:%M:%S)"
export DC_PROCS=40
ST_P1=p1c/lr ST_NAME=stc python -m dc.stack_feats rr_train $S
ST_P1=p1c/lr ST_NAME=stc PRF_NAME=prfc python -m dc.stack_prf rr_train $S
export NN_NAMES="nnp1 ease_l3000 ease_l300 x_cknn_ens8_vote x_cknn_ens8_item s1_ens8" V9_RAW="px tk stc prfc" V9_DST=v9h3_build
rm -rf ../data/feats/v9h3_build
python -m dc.feats9 rr_train $S
mv ../data/feats/v9h3_build ../data/feats/v9h3
echo "GEN3 M1 READY $(date -u +%H:%M:%S)"
