# S2 on v9w + 4 extra per-row scores (S1 nets s1_r1, s1_r3 ; explorer's contrastive neighbourhood x_cknn_vote, x_cknn_item),
# each as raw score + z-score inside the query: tensors data/s2/k256_v9w_y, then 3 seeds, dev numbers
set -e
grep -q S2_TAG dc/s2_prep.py || { echo 'CODE NOT SYNCED'; exit 1; }
S="dev dev_uniform holdout test"
for N in s1_r1 s1_r3; do [ -f ../data/nn/$N/test.npy ] || rsync -a relay:/vol/out/aws/nn/$N ../data/nn/; done
ls ../data/nn/
S2_K=256 S2_DEV=cuda:0 S2_VER=v9w S2_TAG=y S2_NN="s1_r1 s1_r3 x_cknn_vote x_cknn_item" python -m dc.s2_prep rr_train $S
B="--data k256_v9w_y --emb --cross --layers 3 --d 192 --heads 6 --dev cuda:0 --predict $S"
python -m dc.s2_train s2_y_s0 --seed 0 $B --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_y_s1 --seed 1 $B --drop 0.2 --epochs 40 --patience 10 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_y_s2 --seed 2 $B --lr 1e-3 --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_avg s2_y3 s2_y_s0 s2_y_s1 s2_y_s2 > /dev/null
bash scripts/s2_eval.sh s2_y3
echo "S2Y DONE"
