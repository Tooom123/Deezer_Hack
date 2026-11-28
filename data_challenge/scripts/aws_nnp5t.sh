# GPU machine, GPU 0: neural prefix scorer WITH the playlist title as input (NN_TITLE=1). The first attempt at
# lr 1e-3 collapsed (loss 12.5 after 20,000 steps): stop it and retrain at lr 4e-4, best state kept.
# It also scores "title only" queries (cut 0) and writes its own top-300 candidates (interesting for title-only).
for P in $(pgrep -f 'dc.nn_prefix'); do grep -q nnp5t /proc/$P/environ 2>/dev/null && kill $P; done
sleep 3
CUDA_VISIBLE_DEVICES=0 NN_NAME=nnp5t NN_TITLE=1 NN_LR=4e-4 NN_D=256 NN_LAYERS=4 NN_MINF=3 NN_MINUTES=35 NN_RETR=300 python -m dc.nn_prefix
