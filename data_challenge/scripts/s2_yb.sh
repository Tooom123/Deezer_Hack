# S2: more seeds on the k256_v9w_y tensors (v9w + s1_r1, s1_r3, x_cknn_vote, x_cknn_item), alternating recipes
set -e
S="dev dev_uniform holdout test"
B="--data k256_v9w_y --emb --cross --layers 3 --d 192 --heads 6 --dev cuda:1 --predict $S"
for SD in 9 10 11 12 13 14; do
  case $((SD % 3)) in
    0) R="--epochs 25 --patience 8";;
    1) R="--drop 0.2 --epochs 40 --patience 10";;
    2) R="--lr 1e-3 --epochs 25 --patience 8";;
  esac
  python -m dc.s2_train s2_y_s$SD --seed $SD $B $R | grep --line-buffered -E 'best valid|Error'
done
echo "S2YB DONE"
