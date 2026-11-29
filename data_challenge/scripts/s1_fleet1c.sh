# S1: GPU 1 fleet, diversity (after s1_g1_2): 65,536 negatives, 16 min; members alternate "next 10 tracks" target
# and audio projection (when data/audio_small exists); a member starts only if it can end before 03:08 UTC
while [ ! -f ../data/nn/s1_g1_2/test.npy ]; do sleep 15; done
sleep 20; rsync -a ../data/nn/s1_g1_2 relay:/vol/out/aws/nn/ && echo "scores pushed: s1_g1_2"
export CUDA_VISIBLE_DEVICES=1 NN_TITLE=1 NN_HYB=1 NN_MINUTES=16 NN_DROP=0.2 NN_SHIFT=0.5 NN_L2=1e-3 NN_NNEG=65536 NN_D=256 NN_LAYERS=4
for i in 3 4 5 6 7 8; do
  [ -f ../data/s1_stop ] && break
  [ $(date -u +%H%M) -gt 0250 ] && [ $(date -u +%H) -lt 12 ] && break
  export NN_NEXT=0 NN_AUDIO=0
  if [ $((i % 2)) = 1 ]; then export NN_NEXT=10; elif [ -f ../data/audio_small/audio_scale.npy ]; then export NN_AUDIO=1; fi
  export NN_NAME=s1_g1_$i NN_SEED=$((200 + i))
  echo "member $NN_NAME next=$NN_NEXT audio=$NN_AUDIO"
  python -m dc.s1_prefix 2>&1 | grep --line-buffered -E 'audio|last|final|Error|Traceback'
  rsync -a ../data/nn/$NN_NAME relay:/vol/out/aws/nn/ && echo "scores pushed: $NN_NAME"
done
echo "s1_fleet1c DONE"
