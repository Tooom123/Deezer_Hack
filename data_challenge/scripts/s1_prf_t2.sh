# S1 relevance feedback on the 1,000-candidate tree: waits for the gen4 first pass (p1d), rescores the same 6 members
# (k=5 GPU 0, k=10 GPU 1), averages; also pushes the tree-1 mix s1p10_mix18
rsync -a ../data/nn/s1p10_mix18 ../data/nn/s1p5_mix18 relay:/vol/out/aws/nn/ && echo "scores pushed: s1p10_mix18 s1p5_mix18"
until grep -q "GEN4 P1 DONE" /data/logs/gen4.log 2>/dev/null && [ -f /data/t2/Deezer_Hack/data/p1d/lr/test.npy ]; do sleep 20; done
echo "p1d ready $(date -u +%H:%M:%S)"
cp /data/Deezer_Hack/data_challenge/dc/s1_*.py /data/t2/Deezer_Hack/data_challenge/dc/
cd /data/t2/Deezer_Hack/data_challenge
export PYTHONPATH=$PWD NN_TITLE=1 NN_HYB=1 NN_LOAD=1 NN_P1=p1d/lr
run() {  # gpu k
  for m in s1_f0_6:384:6 s1_g1_7:256:4 s1_f0_4:384:6 s1_g1_3:256:4 s1_r5:256:4 s1_f0_3:256:4; do
    IFS=: read n d l <<< "$m"
    CUDA_VISIBLE_DEVICES=$1 NN_PRF=$2 NN_NAME=$n NN_D=$d NN_LAYERS=$l python -m dc.s1_prefix 2>&1 | grep --line-buffered -E 'prf k=. dev:|prf k=10 dev:|Error|Traceback|assert'
  done
}
run 0 5 &
run 1 10 &
wait
B="s1_f0_6 s1_g1_7 s1_f0_4 s1_g1_3 s1_r5 s1_f0_3"
python -m dc.s1_avg s1p5_ens $(for n in $B; do echo -n "s1p5_$n "; done) 2>&1 | grep alone
python -m dc.s1_avg s1p10_ens $(for n in $B; do echo -n "s1p10_$n "; done) 2>&1 | grep alone
python -m dc.s1_avg s1p10_mix18 s1p10_ens s1_ens18 2>&1 | grep alone
python -m dc.s1_avg s1p5_mix18 s1p5_ens s1_ens18 2>&1 | grep alone
echo "T2 PRF ready: /data/t2/Deezer_Hack/data/nn/s1p5_ens s1p10_ens s1p5_mix18 s1p10_mix18"
echo "s1_prf_t2 DONE"
