# S1: s1_r1 recipe + 16,384 artist-hard negatives per step (same artist as a batch positive), 25 min, GPU 0
while pgrep -f "jobs/s1_r2\." > /dev/null; do sleep 15; done
rsync -a ../data/nn/s1_r2 relay:/vol/out/aws/nn/ && echo "scores pushed: s1_r2"
export CUDA_VISIBLE_DEVICES=0 NN_NAME=s1_r6 NN_TITLE=1 NN_HYB=1 NN_MINUTES=25 NN_DROP=0.2 NN_SHIFT=0.5 NN_L2=1e-3 NN_HARD=16384 NN_SEED=5
python -m dc.s1_prefix 2>&1 | grep --line-buffered -v Warning
rsync -a ../data/nn/s1_r6 relay:/vol/out/aws/nn/ && echo "scores pushed: s1_r6"
echo "s1_r6 DONE"
