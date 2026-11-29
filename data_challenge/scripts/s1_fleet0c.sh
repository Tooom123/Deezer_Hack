# S1: GPU 0 fleet (after s1_f0_2): s1_r5 recipe (131,072 negatives), 18 min; even members use the "next 10 tracks"
# target and d 384; a member starts only if it can end before 03:08 UTC
while [ ! -f ../data/nn/s1_f0_2/test.npy ]; do sleep 15; done
sleep 20; rsync -a ../data/nn/s1_f0_2 relay:/vol/out/aws/nn/ && echo "scores pushed: s1_f0_2"
export CUDA_VISIBLE_DEVICES=0 NN_TITLE=1 NN_HYB=1 NN_MINUTES=18 NN_DROP=0.2 NN_SHIFT=0.5 NN_L2=1e-3 NN_NNEG=131072
for i in 3 4 5 6 7 8; do
  [ -f ../data/s1_stop ] && break
  [ $(date -u +%H%M) -gt 0247 ] && [ $(date -u +%H) -lt 12 ] && break
  if [ $((i % 2)) = 0 ]; then export NN_NEXT=10 NN_D=384 NN_LAYERS=6; else export NN_NEXT=0 NN_D=256 NN_LAYERS=4; fi
  export NN_NAME=s1_f0_$i NN_SEED=$((100 + i))
  echo "member $NN_NAME next=$NN_NEXT d=$NN_D"
  python -m dc.s1_prefix 2>&1 | grep --line-buffered -E 'last|final|Error|Traceback'
  rsync -a ../data/nn/$NN_NAME relay:/vol/out/aws/nn/ && echo "scores pushed: $NN_NAME"
done
echo "s1_fleet0c DONE"
