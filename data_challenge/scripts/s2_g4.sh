# S2 generation 4 (machine 2, 1,000-candidate tree under /data/t2): waits for "GEN4 READY", top-256 tensors of p1d with
# v9h4 + dense scores (k256_v9h4_g4), fleet of 6 seeds on GPU $G. G=1 builds the tensors; G=0 waits for them.
set -e
G=${G:-1}; SEEDS=${SEEDS:-600 601 602 603 604 605}; K=${K:-256}
mkdir -p /data/t2/Deezer_Hack/data_challenge/dc
cp /data/Deezer_Hack/data_challenge/dc/s2_*.py /data/t2/Deezer_Hack/data_challenge/dc/
cp /data/Deezer_Hack/data_challenge/scripts/s2_*.sh /data/t2/Deezer_Hack/data_challenge/scripts/ 2>/dev/null || true
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD
S="dev dev_uniform holdout test"
until grep -q 'GEN4 READY' /data/logs/gen4.log 2>/dev/null; do sleep 30; done; sleep 20
TAG=g4k$K
if [ "$G" = 1 ]; then
  NN=""
  for N in s1_ens18 s1_ens12 s1_ens8 s1_r1 s1_r3 s1_r5 s1_r6 s1_f0_1 s1_g1_1 x_cknn_ens12_vote x_cknn_ens12_item x_cknn_ens8_vote x_cknn_ens8_item x_cknn_vote x_cknn_item scv \
           ../explore/nn/x_cknn_vote_n10 ../explore/nn/x_cknn_item_n10 ../explore/nn/x_cknn_vote_last ../explore/nn/x_cknn_item_last ../explore/nn/x_cknn_vote_noid ../explore/nn/x_cknn_item_noid; do
    ok=1; for X in rr_train $S; do [ -f ../data/nn/$N/$X.npy ] || ok=0; done; [ $ok = 1 ] && NN="$NN $N"
  done
  echo "extra scores:$NN"
  S2_K=$K S2_DEV=cuda:1 S2_VER=v9h4 S2_TAG=$TAG S2_P1=p1d/lr S2_NN="$NN" python -m dc.s2_prep rr_train $S
else
  until grep -q "s2_prep\] test:" /data/logs/s2_g4${K}a.log; do sleep 20; done; sleep 5
fi
B="--k $K --data k${K}_v9h4_$TAG --emb --cross --layers 3 --d 192 --heads 6 --dev cuda:$G --predict $S"
for SD in $SEEDS; do
  case $((SD % 3)) in
    0) R="--epochs 25 --patience 8";;
    1) R="--drop 0.2 --epochs 40 --patience 10";;
    2) R="--lr 1e-3 --epochs 25 --patience 8";;
  esac
  python -m dc.s2_train s2_g4k${K}_s$SD --seed $SD $B $R | grep --line-buffered -E 'best valid|Error'
done
echo "S2G4 K$K G$G DONE"
