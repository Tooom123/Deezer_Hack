# S1: hybrid item vector + title token at position 0, GPU 0
export CUDA_VISIBLE_DEVICES=0 NN_NAME=s1_hybt NN_TITLE=1 NN_HYB=1 NN_MINUTES=30 NN_NNEG=32768
python -m dc.s1_prefix 2>&1 | grep --line-buffered -v Warning
echo "s1_hybt DONE"
