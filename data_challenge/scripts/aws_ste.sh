# Machine 1 (one GPU, the freest): the scout's title-only generator by sentence embedding (dc/scout_title_emb.py):
# title -> multilingual-e5-base embedding -> nearest base titles -> vote of their tracks. Output for S5:
# data/nn_title/ste/<set>.npz (qid, tid [n, 500], score [n, 500]) for the title-only queries of each set.
# `transformers` is added to the venv only if nothing already installed would be replaced (jobs are running).
set -e
OUT=$(uv pip install --python /data/venv/bin/python --dry-run transformers 2>&1)
echo "$OUT" | tail -n 12
if echo "$OUT" | grep -qE '^ - '; then echo "STE ABORT: the install would replace an installed package"; exit 3; fi
uv pip install --python /data/venv/bin/python transformers 2>&1 | tail -n 2
nvidia-smi --query-gpu=index,memory.used --format=csv,noheader | tr '\n' ' '; echo
G=$(nvidia-smi --query-gpu=index,memory.used --format=csv,noheader,nounits | sort -t, -k2 -n | head -1 | cut -d, -f1)
HF_HOME=/data/hf HF_HUB_DISABLE_TELEMETRY=1 CUDA_VISIBLE_DEVICES=$G python -m dc.scout_title_emb rr_train dev dev_uniform holdout test 2>&1 | grep --line-buffered -vE 'Warning|warn'
echo "STE JOB DONE $(date -u +%H:%M:%S)"
