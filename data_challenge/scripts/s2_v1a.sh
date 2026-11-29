# S2 v1a: all 97,000 training queries, + collaborative embeddings and cosines to the visible tracks, + cross-attention
set -e
python -m dc.s2_train s2_v1a --emb --cross --layers 3 --d 192 --heads 6 --epochs 10 --dev cuda:0 --predict dev dev_uniform holdout test
bash scripts/s2_eval.sh s2_v1a
echo "S2V1A DONE"
