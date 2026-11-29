# S2 v2a: larger (d 256, 4 layers), 25 epochs, emb + cross
set -e
python -m dc.s2_train s2_v2a --emb --cross --layers 4 --d 256 --heads 8 --epochs 25 --patience 8 --dev cuda:0 --predict dev dev_uniform holdout test
bash scripts/s2_eval.sh s2_v2a
echo "S2V2A DONE"
