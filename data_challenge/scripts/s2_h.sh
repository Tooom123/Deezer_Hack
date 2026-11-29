# S2 generation 2: waits for the orchestrator's gen2 (first pass p1b/lr with x_cknn + s1_ens, features v9h), then
# top-256 tensors of p1b with v9h + the individual S1 scores (data/s2/k256_v9h_h) and a first fleet on GPU 1.
set -e
grep -q 'S2_P1' dc/s2_prep.py || { echo 'CODE NOT SYNCED'; exit 1; }
until [ -f ../data/feats/v9h/test.keys.npz ] && [ -f ../data/p1b/lr/test.npy ] && [ -f ../data/p1b/lr/rr_train.npy ]; do sleep 30; done; sleep 20
S="dev dev_uniform holdout test"
ls ../data/p1b/lr/ ../data/feats/v9h/
NN=""
for N in s1_r1 s1_r3 s1_r5 s1_r6 s1_f0_1 s1_g1_1 x_cknn_vote_n10 x_cknn_item_n10 x_cknn_vote_last x_cknn_item_last x_cknn_vote_noid x_cknn_item_noid; do
  ok=1; for X in rr_train $S; do [ -f ../data/nn/$N/$X.npy ] || ok=0; done; [ $ok = 1 ] && NN="$NN $N"
done
echo "extra scores:$NN"
DC_PROCS=8 S2_K=256 S2_DEV=cuda:1 S2_VER=v9h S2_TAG=h S2_P1=p1b/lr S2_NN="$NN" python -m dc.s2_prep rr_train $S
B="--data k256_v9h_h --emb --cross --layers 3 --d 192 --heads 6 --dev cuda:1 --predict $S"
for SD in 300 301 302 303 304 305; do
  case $((SD % 3)) in
    0) R="--epochs 25 --patience 8";;
    1) R="--drop 0.2 --epochs 40 --patience 10";;
    2) R="--lr 1e-3 --epochs 25 --patience 8";;
  esac
  python -m dc.s2_train s2_h_s$SD --seed $SD $B $R | grep --line-buffered -E 'best valid|Error'
done
echo "S2H DONE"
