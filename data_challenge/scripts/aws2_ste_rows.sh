# Machine 2 (one GPU, 6 CPU processes: generation 4's out-of-fold pass has the rest): the semantic title score on
# the rows of the 1,000-candidate tree (dc/title_emb_rows.py -> /data/t2/.../nn/ste_row), ready for the generation-4
# networks. `transformers` is added to the venv only if nothing already installed would be replaced.
set -e
T1=/data/Deezer_Hack; T2=/data/t2/Deezer_Hack
OUT=$(uv pip install --python /data/venv/bin/python --dry-run transformers 2>&1)
if echo "$OUT" | grep -qE '^ - '; then echo "$OUT" | tail -n 8; echo "STE ABORT: the install would replace an installed package"; exit 3; fi
uv pip install --python /data/venv/bin/python transformers 2>&1 | tail -n 1
cp $T1/data_challenge/dc/title_emb_rows.py $T1/data_challenge/dc/scout_title_emb.py $T2/data_challenge/dc/
cd $T2/data_challenge; export PYTHONPATH=$PWD
G=$(nvidia-smi --query-gpu=index,memory.used --format=csv,noheader,nounits | sort -t, -k2 -n | head -1 | cut -d, -f1)
HF_HOME=/data/hf HF_HUB_DISABLE_TELEMETRY=1 CUDA_VISIBLE_DEVICES=$G STR_PROCS=6 python -m dc.title_emb_rows rr_train dev dev_uniform holdout test 2>&1 | grep --line-buffered -vE 'Warning|warn'
echo "STE ROWS T2 DONE $(date -u +%H:%M:%S)"
