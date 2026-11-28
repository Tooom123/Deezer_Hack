# GPU machine, GPU 1 (beside EASE): neural prefix scorer with the first model's settings, this time saved and also used
# as a candidate generator (its own top 1,000 over the whole vocabulary, data/cands/nnp3/).
CUDA_VISIBLE_DEVICES=1 NN_NAME=nnp3 NN_D=256 NN_LAYERS=4 NN_MINF=2 NN_MINUTES=40 NN_RETR=1000 python -m dc.nn_prefix
