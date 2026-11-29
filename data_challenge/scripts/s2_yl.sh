# S2: larger / deeper variants on the y tensors (valid on rr_train decides)
set -e
S="dev dev_uniform holdout test"
B="--data k256_v9w_y --emb --cross --dev cuda:1 --predict $S"
python -m dc.s2_train s2_yl_a --seed 400 $B --layers 4 --d 256 --heads 8 --lr 3e-4 --epochs 40 --patience 10 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_yl_b --seed 401 $B --layers 6 --d 128 --heads 4 --lr 5e-4 --drop 0.15 --epochs 40 --patience 10 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_yl_c --seed 402 $B --layers 2 --d 384 --heads 8 --lr 3e-4 --drop 0.2 --epochs 40 --patience 10 | grep --line-buffered -E 'best valid|Error'
echo "S2YL DONE"
