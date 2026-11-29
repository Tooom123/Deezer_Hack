# S2 on the v9w features (v9p + st + prf + tk blocks: list context, pseudo-relevance feedback, title words):
# top-256 tensors, then 2 seeds of the v2b recipe, then their dev numbers (alone, with m_lgb_v9w).
set -e
S="dev dev_uniform holdout test"
S2_K=256 S2_DEV=cuda:1 S2_VER=v9w python -m dc.s2_prep rr_train $S
P="--data k256_v9w --emb --cross --layers 3 --d 192 --heads 6 --epochs 25 --patience 8 --dev cuda:1 --predict $S"
for SD in 0 1; do python -m dc.s2_train s2_w_s$SD --seed $SD $P | grep --line-buffered -E 'best valid|Error'; done
python -m dc.s2_avg s2_w2 s2_w_s0 s2_w_s1 > /dev/null
bash scripts/s2_eval.sh s2_w2
echo "S2W DONE"
