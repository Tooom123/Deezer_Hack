# S1: stronger regularisation than s1_r1 (dropout 0.3, window offset 70 %, L2 3e-3), 30 min, GPU 0
export CUDA_VISIBLE_DEVICES=0 NN_NAME=s1_r2 NN_TITLE=1 NN_HYB=1 NN_MINUTES=30 NN_DROP=0.3 NN_SHIFT=0.7 NN_L2=3e-3
python -m dc.s1_prefix 2>&1 | grep --line-buffered -v Warning
echo "s1_r2 DONE"
