# Machine 2, GPU 0: the neural prefix scorer in its stable configuration (nnp1's), with the best state kept (nnp4's last
# state had degraded: 0.131 -> 0.088). Saved as data/models/nn_nnp6.pt so that it can score the rows of any tree.
CUDA_VISIBLE_DEVICES=0 NN_NAME=nnp6 NN_D=256 NN_LAYERS=4 NN_MINF=3 NN_MINUTES=30 NN_RETR=0 python -m dc.nn_prefix
touch /data/logs/nnp6.done
echo "NNP6 DONE $(date -u +%H:%M:%S)"
