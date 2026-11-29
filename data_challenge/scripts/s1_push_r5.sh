# S1: export and push the item vectors of s1_r5 (best single model, 131,072 negatives)
export CUDA_VISIBLE_DEVICES=0 NN_NAME=s1_r5 NN_TITLE=1 NN_HYB=1 NN_DROP=0.2 NN_NNEG=131072 NN_LOAD=1 NN_EXPORT=only
python -m dc.s1_prefix 2>&1 | grep --line-buffered -v Warning
rsync -a ../data/models/s1_items_s1_r5.npy relay:/vol/out/aws/models/ && echo "items pushed: s1_items_s1_r5.npy"
echo "PUSH DONE"
