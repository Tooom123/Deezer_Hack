# Machine 1 (one GPU): the scout's Mult-VAE scorer (dc/scout_vae.py, bag of visible tracks -> rest of the playlist,
# trained on base `val` only). Two jobs of two seeds each (G=0 NAME=scva SEEDS="0 1"; G=1 NAME=scvb SEEDS="2 3"),
# then scripts/aws_scv_avg.sh averages them into nn/scv.
set -e
nvidia-smi --query-gpu=index,memory.used --format=csv,noheader | tr '\n' ' '; echo
CUDA_VISIBLE_DEVICES=${G:-0} SCV_N=250000 SCV_EPOCHS=${EPOCHS:-8} SCV_SEEDS="${SEEDS:-0 1}" SCV_NAME=${NAME:-scva} \
  NN_SETS="dev rr_train dev_uniform holdout test" python -m dc.scout_vae 2>&1 | grep --line-buffered -vE 'step [0-9]*[1-9]00/'
echo "SCV JOB DONE ${NAME:-scva} $(date -u +%H:%M:%S)"
