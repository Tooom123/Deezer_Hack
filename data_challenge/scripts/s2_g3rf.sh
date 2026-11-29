# S2: full g3r fleet on machine 1 (seeds 503-511, both GPUs), then g3rA (12 nets) in the f22 mix vs f22 (tb_v2)
set -e
S="dev dev_uniform holdout test"
B="--data k256_v9h3_g3r --emb --cross --layers 3 --d 192 --heads 6 --predict $S"
run() { case $(($1 % 3)) in 0) R="--epochs 25 --patience 8";; 1) R="--drop 0.2 --epochs 40 --patience 10";; 2) R="--lr 1e-3 --epochs 25 --patience 8";; esac
  python -m dc.s2_train s2_g3r_s$1 --seed $1 $B --dev $2 $R | grep --line-buffered -E 'best valid|Error'; }
(run 503 cuda:0; run 504 cuda:0; run 505 cuda:0; run 506 cuda:0; run 507 cuda:0) &
run 508 cuda:1; run 509 cuda:1; run 510 cuda:1; run 511 cuda:1
wait
python -m dc.s2_avg s2_g3rA $(for i in $(seq 500 511); do echo s2_g3r_s$i; done) > /dev/null
D="dev dev_uniform"
t() { N=$1; shift; python -m dc.ens r_$N --ver v8 --models "$@" --sets $D > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v2 title_only --sets $D > /dev/null
  echo "== $N = $* vs f22"; python -m dc.harness score c_$N --vs f22 | grep -E 'ALL|bootstrap'; }
t r_a s2_g3rA:1
t r_b s2_ens:3 s2_g3rA:1
t r_c s2_ens:2 s2_g3rA:1
t r_d s2_g3B:2 s2_g3rA:2 s2_hA:1 s2_ycA:1 m_lgb_v9h3:1
echo "S2G3RF DONE"
