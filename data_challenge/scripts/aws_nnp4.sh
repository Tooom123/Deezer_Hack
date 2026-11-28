# GPU machine, GPU 1: nnp3 diverged after ~50,000 steps (like nnp2; both had the larger vocabulary and a longer
# schedule at high learning rate). Stop it and train the configuration that was stable on Modal (nnp1), this time
# saved (data/models/nn_nnp4.pt, reusable with NN_LOAD=1 on other rows) and with its own top-1000 candidates.
for P in $(pgrep -f 'jobs/nnp3.sh'); do pkill -P $P; kill $P; done
sleep 3
CUDA_VISIBLE_DEVICES=1 NN_NAME=nnp4 NN_D=256 NN_LAYERS=4 NN_MINF=3 NN_MINUTES=35 NN_RETR=1000 python -m dc.nn_prefix
