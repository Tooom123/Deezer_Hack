# GPU machine, GPU 0: a larger and longer neural prefix scorer (see dc/nn_prefix.py), scores for the v8 rows of every set.
tail -2 /data/pip.log
python -c "import torch, lightgbm, numba; print('env ok', torch.__version__, torch.cuda.device_count())"
CUDA_VISIBLE_DEVICES=0 NN_NAME=nnp2 NN_D=384 NN_LAYERS=6 NN_MINF=2 NN_MINUTES=60 python -m dc.nn_prefix
