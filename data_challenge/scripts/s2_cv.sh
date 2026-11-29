# S2: item vectors of the explorer's contrastive encoder (cknn2) as frozen candidate / visible-track embeddings,
# on the k256_v9w_y tensors: 3 seeds, dev numbers
set -e
grep -q VecTable dc/s2_train.py || { echo 'CODE NOT SYNCED'; exit 1; }
S="dev dev_uniform holdout test"
[ -f ../data/s2/cknn2_model.pt ] || rsync -a relay:/vol/explore/cknn2/model.pt ../data/s2/cknn2_model.pt
python -m dc.s2_vec ../data/s2/cknn2_model.pt cknn2
B="--data k256_v9w_y --vec cknn2 --emb --cross --layers 3 --d 192 --heads 6 --dev cuda:0 --predict $S"
python -m dc.s2_train s2_yv_s0 --seed 100 $B --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_yv_s1 --seed 101 $B --drop 0.2 --epochs 40 --patience 10 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_yv_s2 --seed 102 $B --lr 1e-3 --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_avg s2_yv3 s2_yv_s0 s2_yv_s1 s2_yv_s2 > /dev/null
bash scripts/s2_eval.sh s2_yv3
echo "S2CV DONE"
