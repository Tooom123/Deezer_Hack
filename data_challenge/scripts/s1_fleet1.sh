# S1: seed fleet on GPU 1 (s1_r1 recipe with 65,536 negatives, 16 min each, d 256 / 384 alternating), after s1_r5; stops on ../data/s1_stop or after 03:15 UTC
while pgrep -f "jobs/s1_r5\." > /dev/null; do sleep 15; done
export CUDA_VISIBLE_DEVICES=1 NN_TITLE=1 NN_HYB=1 NN_MINUTES=16 NN_DROP=0.2 NN_SHIFT=0.5 NN_L2=1e-3 NN_NNEG=65536
for i in 1 2 3 4 5 6 7 8; do
  [ -f ../data/s1_stop ] && break
  [ $(date -u +%H%M) -gt 0315 ] && [ $(date -u +%H) -lt 12 ] && break
  if [ $((i % 2)) = 0 ]; then export NN_D=384 NN_LAYERS=6; else export NN_D=256 NN_LAYERS=4; fi
  export NN_NAME=s1_g1_$i NN_SEED=$((200 + i))
  python -m dc.s1_prefix 2>&1 | grep --line-buffered -E 'last|final|scored|Error|Traceback'
  rsync -a ../data/nn/$NN_NAME relay:/vol/out/aws/nn/ && echo "scores pushed: $NN_NAME"
done
echo "s1_fleet1 DONE"
