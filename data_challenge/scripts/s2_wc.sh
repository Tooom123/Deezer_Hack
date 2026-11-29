# S2: 6 more seeds (8-13) on the v9w tensors (GPU given in $1 of the name: this one GPU 1), alternating v2b / v3a / v3b recipes
set -e
S="dev dev_uniform holdout test"
B="--data k256_v9w --emb --cross --layers 3 --d 192 --heads 6 --dev cuda:1 --predict $S"
python -m dc.s2_train s2_w_s8 --seed 8 $B --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_w_s9 --seed 9 $B --drop 0.2 --epochs 40 --patience 10 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_w_s10 --seed 10 $B --lr 1e-3 --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_w_s11 --seed 11 $B --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_w_s12 --seed 12 $B --drop 0.2 --epochs 40 --patience 10 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_w_s13 --seed 13 $B --lr 1e-3 --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
echo "S2WC DONE"
