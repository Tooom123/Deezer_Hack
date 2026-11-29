# S1 relevance feedback: rescore 6 members with the prefix extended by the k best out-of-fold first-pass rows
# (k=5 on GPU 0, k=10 on GPU 1, in parallel), then averages and alone scores on dev
ls ../data/p1c/lr/
export NN_TITLE=1 NN_HYB=1 NN_LOAD=1
run() {  # gpu k
  for m in s1_f0_6:384:6 s1_g1_7:256:4 s1_f0_4:384:6 s1_g1_3:256:4 s1_r5:256:4 s1_f0_3:256:4; do
    IFS=: read n d l <<< "$m"
    CUDA_VISIBLE_DEVICES=$1 NN_PRF=$2 NN_NAME=$n NN_D=$d NN_LAYERS=$l python -m dc.s1_prefix 2>&1 | grep --line-buffered -E 'prf|Error|Traceback|assert'
  done
}
run 0 5 &
run 1 10 &
wait
B="s1_f0_6 s1_g1_7 s1_f0_4 s1_g1_3 s1_r5 s1_f0_3"
python -m dc.s1_avg s1_e6base $B 2>&1 | grep alone
python -m dc.s1_avg s1p5_ens $(for n in $B; do echo -n "s1p5_$n "; done) 2>&1 | grep alone
python -m dc.s1_avg s1p10_ens $(for n in $B; do echo -n "s1p10_$n "; done) 2>&1 | grep alone
python -m dc.s1_avg s1p5_mix18 s1p5_ens s1_ens18 2>&1 | grep alone
python -m dc.s1_avg s1p10_mix18 s1p10_ens s1_ens18 2>&1 | grep alone
python -m dc.s1_avg s1p_mix3 s1p5_ens s1p10_ens s1_ens18 2>&1 | grep alone
echo "s1_prf DONE"
