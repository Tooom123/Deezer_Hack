# S1: tier = average of every finished S1 scorer (alone >= 0.16), pushed as nn/s1_ens<N> (N = number of models)
M="s1_r1 s1_r3"
for d in ../data/nn/s1_r5 ../data/nn/s1_r6 ../data/nn/s1_f0_* ../data/nn/s1_g1_*; do [ -f $d/test.npy ] && M="$M $(basename $d)"; done
N=$(echo $M | wc -w)
echo "tier s1_ens$N members: $M"
python -m dc.s1_avg s1_ens$N $M
rsync -a ../data/nn/s1_ens$N relay:/vol/out/aws/nn/ && echo "scores pushed: s1_ens$N"
echo "s1_tier DONE"
