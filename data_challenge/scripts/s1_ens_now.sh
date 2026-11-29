# S1: alone score of the average of every finished S1 scorer so far (no bench), pushed as s1_ens2
M="s1_r1 s1_r3"
for d in ../data/nn/s1_r5 ../data/nn/s1_r6 ../data/nn/s1_f0_* ../data/nn/s1_g1_*; do [ -f $d/test.npy ] && M="$M $(basename $d)"; done
echo "members: $M"
python -m dc.s1_avg s1_ens2 $M
rsync -a ../data/nn/s1_ens2 relay:/vol/out/aws/nn/ && echo "scores pushed: s1_ens2"
echo "s1_ens_now DONE"
