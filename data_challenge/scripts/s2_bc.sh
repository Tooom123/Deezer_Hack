# S2 batch C (GPU 1, next to batch B): 4 seeds of the v3b recipe (lr 1e-3, 25 epochs)
set -e
P="--emb --cross --layers 3 --d 192 --heads 6 --lr 1e-3 --epochs 25 --patience 8 --dev cuda:1 --predict dev dev_uniform holdout test"
for SD in 31 32 33 34; do python -m dc.s2_train s2_v3b_s$SD --seed $SD $P | grep --line-buffered -E 'best valid|Error'; done
echo "S2BC DONE"
