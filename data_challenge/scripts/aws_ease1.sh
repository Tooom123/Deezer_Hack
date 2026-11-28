# GPU machine, GPU 0: EASE on the 70,000 most frequent tracks (dc/ease.py), lambda sweep; for each lambda the scores of
# the v8 rows and its own top-300 candidates for every set.
for P in $(pgrep -f 'jobs/nnp2.sh'); do pkill -P $P; kill $P; done      # nnp2 diverged (loss 6.2 -> 12.5): stop it, free GPU 0
sleep 3
CUDA_VISIBLE_DEVICES=0 EASE_N=70000 EASE_LAMBDAS="300 1000 100 3000" python -m dc.ease
