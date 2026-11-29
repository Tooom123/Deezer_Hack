# S2 generation 3: waits for p1c/lr + feats/v9h3 (orchestrator), tensors k256_v9h3_g3 (top 256 of p1c, v9h3 + dense
# scores), then a fleet of 6 seeds on GPU $G (default 1). A second copy with G=0 and SEEDS=... can run alongside.
set -e
G=${G:-1}; SEEDS=${SEEDS:-500 501 502 503 504 505}
S="dev dev_uniform holdout test"
until [ -f ../data/feats/v9h3/test.keys.npz ] && [ -f ../data/p1c/lr/test.npy ] && [ -f ../data/p1c/lr/rr_train.npy ]; do sleep 30; done; sleep 30
if [ "$G" = 1 ]; then
  NN=""
  for N in s1_ens8 x_cknn_ens8_vote x_cknn_ens8_item s1_r1 s1_r3 s1_r5 s1_r6 s1_f0_1 s1_g1_1 x_cknn_vote_n10 x_cknn_item_n10 x_cknn_vote_last x_cknn_item_last x_cknn_vote_noid x_cknn_item_noid; do
    ok=1; for X in rr_train $S; do [ -f ../data/nn/$N/$X.npy ] || ok=0; done; [ $ok = 1 ] && NN="$NN $N"
  done
  echo "extra scores:$NN"
  S2_K=256 S2_DEV=cuda:1 S2_VER=v9h3 S2_TAG=g3 S2_P1=p1c/lr S2_NN="$NN" python -m dc.s2_prep rr_train $S
else
  until grep -q 's2_prep\] test:' /data/logs/s2_g3.log; do sleep 20; done; sleep 5
fi
B="--data k256_v9h3_g3 --emb --cross --layers 3 --d 192 --heads 6 --dev cuda:$G --predict $S"
for SD in $SEEDS; do
  case $((SD % 3)) in
    0) R="--epochs 25 --patience 8";;
    1) R="--drop 0.2 --epochs 40 --patience 10";;
    2) R="--lr 1e-3 --epochs 25 --patience 8";;
  esac
  python -m dc.s2_train s2_g3_s$SD --seed $SD $B $R | grep --line-buffered -E 'best valid|Error'
done
echo "S2G3 G$G DONE"
