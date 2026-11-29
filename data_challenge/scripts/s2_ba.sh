# S2 batch A (GPU 0): 4 seeds of the v3a recipe (dropout 0.2, up to 40 epochs), for the seed ensemble
set -e
P="--emb --cross --layers 3 --d 192 --heads 6 --drop 0.2 --epochs 40 --patience 10 --dev cuda:0 --predict dev dev_uniform holdout test"
for SD in 11 12 13 14; do python -m dc.s2_train s2_v3a_s$SD --seed $SD $P | grep --line-buffered -E 'best valid|Error'; done
echo "S2BA DONE"
