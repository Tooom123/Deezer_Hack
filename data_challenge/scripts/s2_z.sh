# S2 "z" inputs: v9w + every S1 score available (s1_ens = mean of 4, r1, r3, r5, r6, f0_1, g1_1) + cknn vote/item,
# raw + z-score in the query (data/s2/k256_v9w_z); S1 item vectors of s1_r5 as frozen embeddings for some seeds.
set -e
grep -q 'unit norm (zero rows' dc/s2_train.py || { echo 'CODE NOT SYNCED'; exit 1; }
S="dev dev_uniform holdout test"
NN=""
for N in s1_ens s1_r1 s1_r3 s1_r5 s1_r6 s1_f0_1 s1_g1_1; do
  [ -f ../data/nn/$N/test.npy ] || rsync -a relay:/vol/out/aws/nn/$N ../data/nn/ || true
  ok=1; for X in rr_train $S; do [ -f ../data/nn/$N/$X.npy ] || ok=0; done
  [ $ok = 1 ] && NN="$NN $N"
done
echo "S1 scores used:$NN"
S2_K=256 S2_DEV=cuda:0 S2_VER=v9w S2_TAG=z S2_NN="$NN x_cknn_vote x_cknn_item" python -m dc.s2_prep rr_train $S
[ -f ../data/s2/vec_s1r5.npy ] || rsync -a relay:/vol/out/aws/models/s1_items_s1_r5.npy ../data/s2/vec_s1r5.npy
B="--data k256_v9w_z --emb --cross --layers 3 --d 192 --heads 6 --dev cuda:0 --predict $S"
python -m dc.s2_train s2_z_s0 --seed 200 $B --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_zv_s0 --seed 201 --vec s1r5 $B --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_z_s1 --seed 202 $B --drop 0.2 --epochs 40 --patience 10 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_zv_s1 --seed 203 --vec s1r5 $B --lr 1e-3 --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
echo "S2Z DONE"
