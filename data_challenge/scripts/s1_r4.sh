# S1: s1_r1 recipe, other seed, lr 6e-4, id table for freq >= 5 (variant for averaging), 25 min, GPU 0 (after s1_r2)
while pgrep -f "jobs/s1_r2\." > /dev/null; do sleep 15; done
export CUDA_VISIBLE_DEVICES=0 NN_NAME=s1_r4 NN_TITLE=1 NN_HYB=1 NN_MINUTES=25 NN_DROP=0.2 NN_SHIFT=0.5 NN_L2=1e-3 NN_LR=6e-4 NN_MINF=5 NN_SEED=7
python -m dc.s1_prefix 2>&1 | grep --line-buffered -v Warning
rsync -a ../data/nn/s1_r4 relay:/vol/out/aws/nn/ && echo "scores pushed: s1_r4"
echo "s1_r4 DONE"
