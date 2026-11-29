# S1: s1_r1 recipe at a larger size (d=384, 6 layers), 30 min, GPU 1 (queued after s1_r1)
while pgrep -f "jobs/s1_r1\." > /dev/null; do sleep 15; done
export CUDA_VISIBLE_DEVICES=1 NN_NAME=s1_r3 NN_TITLE=1 NN_HYB=1 NN_MINUTES=30 NN_DROP=0.2 NN_SHIFT=0.5 NN_L2=1e-3 NN_D=384 NN_LAYERS=6
python -m dc.s1_prefix 2>&1 | grep --line-buffered -v Warning
echo "s1_r3 DONE"
