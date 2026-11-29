# Machine 1 (one GPU for the embeddings, then one CPU process): the scout's second title-only generator
# (dc/scout_title_emb2.py): longer cut per title, artist vote spread to the artist's tracks, settings chosen on
# rr_train for the recall ceiling of the 500 candidates. Output for S5: data/nn_title/ste2/<set>.npz.
set -e
G=$(nvidia-smi --query-gpu=index,memory.used --format=csv,noheader,nounits | sort -t, -k2 -n | head -1 | cut -d, -f1)
HF_HOME=/data/hf HF_HUB_DISABLE_TELEMETRY=1 CUDA_VISIBLE_DEVICES=$G STE_TUNE=1000 OMP_NUM_THREADS=4 \
  python -m dc.scout_title_emb2 rr_train dev dev_uniform holdout test 2>&1 | grep --line-buffered -vE 'Warning|warn'
echo "STE2 JOB DONE $(date -u +%H:%M:%S)"
