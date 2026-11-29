# S2 gen 3 on the top 384 of p1c (diversity for the final blend): tensors k384_v9h3_g3, 3 seeds per GPU, blends vs f22
set -e
S="dev dev_uniform holdout test"
NN=$(grep 'extra scores:' /data/logs/s2_g3.log | head -1 | sed 's/extra scores://')
S2_K=384 S2_DEV=cuda:1 S2_VER=v9h3 S2_TAG=g3 S2_P1=p1c/lr S2_NN="$NN" python -m dc.s2_prep rr_train $S
B="--k 384 --data k384_v9h3_g3 --emb --cross --layers 3 --d 192 --heads 6 --predict $S"
run() { case $(($1 % 3)) in 0) R="--epochs 25 --patience 8";; 1) R="--drop 0.2 --epochs 40 --patience 10";; 2) R="--lr 1e-3 --epochs 25 --patience 8";; esac
  python -m dc.s2_train s2_g3k_s$1 --seed $1 $B --dev $2 $R | grep --line-buffered -E 'best valid|Error'; }
(run 700 cuda:0; run 701 cuda:0; run 702 cuda:0) &
run 703 cuda:1; run 704 cuda:1; run 705 cuda:1
wait
python -m dc.s2_avg s2_g3kA s2_g3k_s700 s2_g3k_s701 s2_g3k_s702 s2_g3k_s703 s2_g3k_s704 s2_g3k_s705 > /dev/null
D="dev dev_uniform"
t() { N=$1; shift; python -m dc.ens r_$N --ver v8 --models "$@" --sets $D > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v2 title_only --sets $D > /dev/null
  echo "== $N = $* vs f22"; python -m dc.harness score c_$N --vs f22 | grep -E 'ALL|bootstrap'; }
t k_ref s2_ens:1
t k_a s2_g3kA:1
t k_b s2_ens:3 s2_g3kA:1
t k_c s2_ens:2 s2_g3kA:1
t k_d s2_g3B:2 s2_g3kA:1 s2_hA:1 s2_ycA:1 m_lgb_v9h3:1
echo "S2G3K DONE"
