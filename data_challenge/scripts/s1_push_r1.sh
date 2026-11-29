# S1: push the row scores of s1_r1 and s1_hybt to the hub, then export and push the item vectors of s1_r1
rsync -a ../data/nn/s1_r1 ../data/nn/s1_hybt relay:/vol/out/aws/nn/ && echo "scores pushed: s1_r1 s1_hybt"
export CUDA_VISIBLE_DEVICES=0 NN_NAME=s1_r1 NN_TITLE=1 NN_HYB=1 NN_DROP=0.2 NN_LOAD=1 NN_EXPORT=only
python -m dc.s1_prefix 2>&1 | grep --line-buffered -v Warning
rsync -a ../data/models/s1_items_s1_r1.npy relay:/vol/out/aws/models/ && echo "items pushed: s1_items_s1_r1.npy"
echo "PUSH DONE"
