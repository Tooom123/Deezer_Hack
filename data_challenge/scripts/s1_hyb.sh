# S1: hybrid item vector (id + artist + album + cf), no title, GPU 1
export CUDA_VISIBLE_DEVICES=1 NN_NAME=s1_hyb NN_TITLE=0 NN_HYB=1 NN_MINUTES=30 NN_NNEG=32768
python -m dc.s1_prefix 2>&1 | grep --line-buffered -v Warning
echo "s1_hyb DONE"
