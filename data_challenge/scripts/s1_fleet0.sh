# S1: seed fleet on GPU 0 (s1_r1 recipe, 16 min each), after s1_r6; stops when ../data/s1_stop exists or after 03:15 UTC
while pgrep -f "jobs/s1_r6\." > /dev/null; do sleep 15; done
export CUDA_VISIBLE_DEVICES=0 NN_TITLE=1 NN_HYB=1 NN_MINUTES=16 NN_DROP=0.2 NN_SHIFT=0.5 NN_L2=1e-3
for i in 1 2 3 4 5 6 7 8; do
  [ -f ../data/s1_stop ] && break
  [ $(date -u +%H%M) -gt 0315 ] && [ $(date -u +%H) -lt 12 ] && break
  export NN_NAME=s1_f0_$i NN_SEED=$((100 + i))
  python -m dc.s1_prefix 2>&1 | grep --line-buffered -E 'last|final|scored|Error|Traceback'
  rsync -a ../data/nn/$NN_NAME relay:/vol/out/aws/nn/ && echo "scores pushed: $NN_NAME"
done
echo "s1_fleet0 DONE"
