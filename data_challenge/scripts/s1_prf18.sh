# S1 relevance feedback, k=10, the 12 other members of s1_ens18 (two GPUs), then 18-member average and its mix with s1_ens18
export NN_TITLE=1 NN_HYB=1 NN_LOAD=1 NN_PRF=10
run() {  # gpu members...
  g=$1; shift
  for m in "$@"; do
    IFS=: read n d l a <<< "$m"
    CUDA_VISIBLE_DEVICES=$g NN_NAME=$n NN_D=$d NN_LAYERS=$l NN_AUDIO=$a python -m dc.s1_prefix 2>&1 | grep --line-buffered -E 'dev:|Error|Traceback|assert'
  done
}
run 0 s1_r1:256:4:0 s1_r3:384:6:0 s1_r6:256:4:0 s1_f0_1:256:4:0 s1_f0_2:256:4:0 s1_f0_5:256:4:0 &
run 1 s1_f0_7:256:4:0 s1_g1_1:256:4:0 s1_g1_2:384:6:0 s1_g1_4:256:4:1 s1_g1_5:256:4:0 s1_g1_6:256:4:1 &
wait
M="s1_r1 s1_r3 s1_r5 s1_r6 s1_f0_1 s1_f0_2 s1_f0_3 s1_f0_4 s1_f0_5 s1_f0_6 s1_f0_7 s1_g1_1 s1_g1_2 s1_g1_3 s1_g1_4 s1_g1_5 s1_g1_6 s1_g1_7"
python -m dc.s1_avg s1p10_ens18 $(for n in $M; do echo -n "s1p10_$n "; done) 2>&1 | grep alone
python -m dc.s1_avg s1p10_mix36 s1p10_ens18 s1_ens18 2>&1 | grep alone
echo "s1_prf18 DONE"
