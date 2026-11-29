# S2 v1b: as v1a + hashed artist and album embeddings (candidates and visible tracks)
set -e
python -m dc.s2_train s2_v1b --emb --cross --ids --layers 3 --d 192 --heads 6 --epochs 10 --dev cuda:1 --predict dev dev_uniform holdout test
bash scripts/s2_eval.sh s2_v1b
echo "S2V1B DONE"
