# S2 gen 4, family g4a384 (machine 2): top 384 of p1d on the first-pass matrix v9g4 + dense scores, 3 seeds per GPU,
# then blends vs f22 (s2_ens of machine 1 mapped onto these rows by dc.s2_map)
set -e
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD OMP_NUM_THREADS=4 DC_PROCS=8
S="dev dev_uniform holdout test"
ok() { for X in rr_train $S; do [ -f ../data/nn/$1/$X.npy ] || return 1; done; }
NN=""
for N in s1_ens18 s1_ens12 s1_ens8 s1_r1 s1_r3 s1_r5 s1_r6 s1_f0_1 s1_g1_1 x_cknn_ens12_vote x_cknn_ens12_item x_cknn_ens8_vote x_cknn_ens8_item \
         ../explore/nn/x_cknn_vote_n10 ../explore/nn/x_cknn_item_n10 ../explore/nn/x_cknn_vote_last ../explore/nn/x_cknn_item_last ../explore/nn/x_cknn_vote_noid ../explore/nn/x_cknn_item_noid; do
  ok $N && NN="$NN $N"
done
echo "extra scores:$NN"
S2_K=384 S2_DEV=cuda:1 S2_VER=v9g4 S2_TAG=g4a384 S2_P1=p1d/lr S2_NN="$NN" python -m dc.s2_prep rr_train $S
B="--k 384 --data k384_v9g4_g4a384 --emb --cross --layers 3 --d 192 --heads 6 --predict $S"
run() { case $(($1 % 3)) in 0) R="--epochs 25 --patience 8";; 1) R="--drop 0.2 --epochs 40 --patience 10";; 2) R="--lr 1e-3 --epochs 25 --patience 8";; esac
  python -m dc.s2_train s2_g4a384_s$1 --seed $1 $B --dev $2 $R | grep --line-buffered -E 'best valid|Error'; }
(run 800 cuda:0; run 801 cuda:0; run 802 cuda:0) &
run 803 cuda:1; run 804 cuda:1; run 805 cuda:1
wait
echo "S2G4A384 DONE"
