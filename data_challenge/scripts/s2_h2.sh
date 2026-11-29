# S2 generation 2, second fleet on GPU 0: waits for the k256_v9h_h tensors written by job s2_hc
set -e
until grep -q 's2_prep\] test:' /data/logs/s2_hc.log; do sleep 20; done
sleep 5
S="dev dev_uniform holdout test"
B="--data k256_v9h_h --emb --cross --layers 3 --d 192 --heads 6 --dev cuda:0 --predict $S"
for SD in 306 307 308 309 310 311; do
  case $((SD % 3)) in
    0) R="--epochs 25 --patience 8";;
    1) R="--drop 0.2 --epochs 40 --patience 10";;
    2) R="--lr 1e-3 --epochs 25 --patience 8";;
  esac
  python -m dc.s2_train s2_h_s$SD --seed $SD $B $R | grep --line-buffered -E 'best valid|Error'
done
echo "S2H2 DONE"
