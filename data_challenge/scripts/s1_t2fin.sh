# S1: tier on both trees. Members = every finished S1 scorer of tree 1 (same rule as s1_tier.sh); each is rescored
# on the 1,000-candidate tree from its checkpoint, then averaged there and in tree 1 into s1_ens<N> (pushed)
T1=/data/Deezer_Hack/data
M="s1_r1 s1_r3"
for d in $T1/nn/s1_r5 $T1/nn/s1_r6 $T1/nn/s1_f0_* $T1/nn/s1_g1_*; do [ -f $d/test.npy ] && M="$M $(basename $d)"; done
N=$(echo $M | wc -w)
echo "tier s1_ens$N members: $M"
[ -d $T1/nn/s1_ens$N ] || { python -m dc.s1_avg s1_ens$N $M; rsync -a $T1/nn/s1_ens$N relay:/vol/out/aws/nn/ && echo "scores pushed: s1_ens$N"; }
for n in $M; do rsync -a $T1/nn/$n relay:/vol/out/aws/nn/; done; echo "members pushed"
cp /data/Deezer_Hack/data_challenge/dc/s1_*.py /data/t2/Deezer_Hack/data_challenge/dc/
cd /data/t2/Deezer_Hack/data_challenge
export PYTHONPATH=$PWD CUDA_VISIBLE_DEVICES=${GPU:-0} NN_TITLE=1 NN_HYB=1 NN_LOAD=1
for n in $M; do
  [ -f ../data/nn/$n/test.npy ] && continue
  d=256; l=4; a=0; i=${n##*_}
  case $n in s1_r3|s1_g1_2) d=384; l=6 ;; s1_f0_*) [ $((i % 2)) = 0 ] && { d=384; l=6; } ;; s1_g1_*) [ $i -ge 4 ] && [ $((i % 2)) = 0 ] && a=1 ;; esac
  NN_NAME=$n NN_D=$d NN_LAYERS=$l NN_AUDIO=$a python -m dc.s1_prefix 2>&1 | grep --line-buffered -E 'final|Error|Traceback'
done
python -m dc.s1_avg s1_ens$N $M
echo "T2 tier ready: /data/t2/Deezer_Hack/data/nn/s1_ens$N"
echo "s1_t2fin DONE"
