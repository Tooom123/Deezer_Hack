# Machine 2, 1,000-candidate tree: mix of the augmented networks. Waits for the augmented tree-1 ensemble on the hub
# (relay:/vol/out/aws/s2/$SRC, from scripts/aws_reaug_ens1.sh or aws_reaug_ens.sh), reports it on these rows
# (dc/s2_map.py) and mixes it by rank positions (dc/s2_mix.py) with the augmented generation-4 networks, with a few
# weights, each compared with f23 on dev and dev_uniform. Predictions are written for the four sets.
#   env SRC (ens_m1C1), TAG (c1), G4 (s2_g4dA12: raw mean of the 12 augmented g4a networks)
set -e
SRC=${SRC:-ens_m1C1}; TAG=${TAG:-c1}; G4=${G4:-s2_g4dA12}
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD OMP_NUM_THREADS=4
S="dev dev_uniform holdout test"
until ssh -o ConnectTimeout=10 relay test -f /vol/out/aws/s2/$SRC/test.npy; do sleep 20; done; sleep 15
mkdir -p ../data/s2/$SRC; rsync -a relay:/vol/out/aws/s2/$SRC/ ../data/s2/$SRC/
until [ -f ../data/preds/$G4/test.npy ]; do sleep 20; done; sleep 5
python -m dc.s2_map ../data/s2/$SRC s2_m1n_$TAG --nan --sets $S > /dev/null
t() { N=$1; shift; python -m dc.s2_mix $N "$@" --sets $S > /dev/null
  python -m dc.ens r_$N --ver v8 --models $N:1 --sets dev dev_uniform > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v2 title_only --sets dev dev_uniform > /dev/null
  echo "== $N = mix $* vs f23"; python -m dc.harness score c_$N --vs f23 | grep -E 'ALL|bootstrap'; }
t mx_${TAG}_12 $G4:1 s2_m1n_$TAG:2
t mx_${TAG}_11 $G4:1 s2_m1n_$TAG:1
[ -f ../data/preds/s2_g4bC/test.npy ] && t mx_${TAG}_b $G4:2 s2_g4bC:1 s2_m1n_$TAG:4
[ -f ../data/preds/s2_g4bC/test.npy ] && t mx_${TAG}_b2 $G4:1 s2_g4bC:1 s2_m1n_$TAG:2
echo "MIXC DONE $TAG $(date -u +%H:%M:%S)"
