# S1: regularised variant of s1_hybt (dropout 0.2, random window offset half the time, L2 1e-3 on item vectors), GPU 1
export CUDA_VISIBLE_DEVICES=1 NN_NAME=s1_r1 NN_TITLE=1 NN_HYB=1 NN_MINUTES=20 NN_DROP=0.2 NN_SHIFT=0.5 NN_L2=1e-3
python -m dc.s1_prefix 2>&1 | grep --line-buffered -v Warning
echo "s1_r1 DONE"
