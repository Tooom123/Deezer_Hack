# S2 generation 4, second family with relevance-feedback scores (machine 2): waits for the g4 tensors + s1p5_ens/s1p10_ens
# (and x_cknnp5_* if present within 15 min), tensors k256_v9h4_g4r, 3 seeds per GPU next to the first fleet
set -e
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD
S="dev dev_uniform holdout test"
until grep -q 's2_prep\] test:' /data/logs/s2_g4256a.log; do sleep 30; done
ok() { for X in rr_train $S; do [ -f ../data/nn/$1/$X.npy ] || return 1; done; }
until ok s1p5_ens && ok s1p10_ens; do sleep 30; done
for i in $(seq 1 30); do ok x_cknnp5_vote && ok x_cknnp5_item && break; sleep 30; done
NN=$(grep 'extra scores:' /data/logs/s2_g4256a.log | tail -1 | sed 's/extra scores://')
RF="s1p5_ens s1p10_ens"; ok x_cknnp5_vote && ok x_cknnp5_item && RF="$RF x_cknnp5_vote x_cknnp5_item"
echo "extra scores:$NN $RF"
S2_K=256 S2_DEV=cuda:0 S2_VER=v9h4 S2_TAG=g4r S2_P1=p1d/lr S2_NN="$NN $RF" python -m dc.s2_prep rr_train $S
B="--data k256_v9h4_g4r --emb --cross --layers 3 --d 192 --heads 6 --predict $S"
run() { case $(($1 % 3)) in 0) R="--epochs 25 --patience 8";; 1) R="--drop 0.2 --epochs 40 --patience 10";; 2) R="--lr 1e-3 --epochs 25 --patience 8";; esac
  python -m dc.s2_train s2_g4r_s$1 --seed $1 $B --dev $2 $R | grep --line-buffered -E 'best valid|Error'; }
(run 600 cuda:0; run 601 cuda:0; run 602 cuda:0) &
run 603 cuda:1; run 604 cuda:1; run 605 cuda:1
wait
echo "S2G4R DONE"
