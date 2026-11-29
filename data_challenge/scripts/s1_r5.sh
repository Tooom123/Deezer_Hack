# S1: s1_r1 recipe with 4x more shared negatives (131,072), seed 11, 25 min, GPU 1 (after s1_r3)
while pgrep -f "jobs/s1_r3\." > /dev/null; do sleep 15; done
rsync -a ../data/nn/s1_r3 relay:/vol/out/aws/nn/ && echo "scores pushed: s1_r3"
export CUDA_VISIBLE_DEVICES=1 NN_NAME=s1_r5 NN_TITLE=1 NN_HYB=1 NN_MINUTES=25 NN_DROP=0.2 NN_SHIFT=0.5 NN_L2=1e-3 NN_NNEG=131072 NN_SEED=11
python -m dc.s1_prefix 2>&1 | grep --line-buffered -v Warning
rsync -a ../data/nn/s1_r5 relay:/vol/out/aws/nn/ && echo "scores pushed: s1_r5"
echo "s1_r5 DONE"
