# S2: 6 more seeds (14-19) on the v9w tensors (GPU given in $1 of the name: this one GPU 1), alternating v2b / v3a / v3b recipes
set -e
S="dev dev_uniform holdout test"
B="--data k256_v9w --emb --cross --layers 3 --d 192 --heads 6 --dev cuda:0 --predict $S"
python -m dc.s2_train s2_w_s14 --seed 14 $B --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_w_s15 --seed 15 $B --drop 0.2 --epochs 40 --patience 10 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_w_s16 --seed 16 $B --lr 1e-3 --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_w_s17 --seed 17 $B --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_w_s18 --seed 18 $B --drop 0.2 --epochs 40 --patience 10 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_w_s19 --seed 19 $B --lr 1e-3 --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
echo "S2WD DONE"
