# S2: more g3s seeds (gen 3 + scv + s1_ens12) on GPU $G
set -e
G=${G:-1}; SEEDS=${SEEDS:-503 504 505}
S="dev dev_uniform holdout test"
B="--data k256_v9h3_g3s --emb --cross --layers 3 --d 192 --heads 6 --dev cuda:$G --predict $S"
for SD in $SEEDS; do
  case $((SD % 3)) in
    0) R="--epochs 25 --patience 8";;
    1) R="--drop 0.2 --epochs 40 --patience 10";;
    2) R="--lr 1e-3 --epochs 25 --patience 8";;
  esac
  python -m dc.s2_train s2_g3s_s$SD --seed $SD $B $R | grep --line-buffered -E 'best valid|Error'
done
echo "S2G3SX G$G DONE"
