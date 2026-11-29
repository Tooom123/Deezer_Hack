# S2 on the whole list (top 500 = every candidate): tensors data/s2/k500, then 2 seeds of the v2b recipe, dev numbers
set -e
S="dev dev_uniform holdout test"
S2_K=500 S2_DEV=cuda:0 python -m dc.s2_prep rr_train $S
P="--k 500 --emb --cross --layers 3 --d 192 --heads 6 --epochs 25 --patience 8 --dev cuda:0 --predict $S"
for SD in 0 1; do python -m dc.s2_train s2_k500_s$SD --seed $SD $P | grep --line-buffered -E 'best valid|Error'; done
python -m dc.s2_avg s2_k500x2 s2_k500_s0 s2_k500_s1 > /dev/null
bash scripts/s2_eval.sh s2_k500x2
echo "S2K500 DONE"
