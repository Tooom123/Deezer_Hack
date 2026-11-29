# S2: send preds/s2_ens (machine-1 rows) and the machine-1 v8 keys to the hub, for dc.s2_map on machine 2
set -e
T=../data/s2/push_ens; rm -rf $T; mkdir -p $T
for S in dev dev_uniform holdout test; do cp ../data/preds/s2_ens/$S.npy $T/; cp ../data/feats/v8/$S.keys.npz $T/; done
ssh relay 'mkdir -p /vol/out/aws/s2'
rsync -a $T/ relay:/vol/out/aws/s2/ens_m1/
ssh relay 'ls -la /vol/out/aws/s2/ens_m1/'
echo "PUSHENS DONE"
