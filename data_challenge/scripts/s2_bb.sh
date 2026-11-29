# S2 batch B (GPU 1): 3 more seeds of the v4 recipe (+ nnp4 item embeddings), for the seed ensemble
set -e
P="--nnp nnp4 --emb --cross --layers 3 --d 192 --heads 6 --epochs 25 --patience 8 --dev cuda:1 --predict dev dev_uniform holdout test"
for SD in 21 22 23; do python -m dc.s2_train s2_v4_s$SD --seed $SD $P | grep --line-buffered -E 'best valid|Error'; done
echo "S2BB DONE"
