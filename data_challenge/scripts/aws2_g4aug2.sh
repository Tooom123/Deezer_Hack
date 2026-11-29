# Machine 2, 1,000-candidate tree. (1) What the augmented generation-4 family (s2_g4dA, --cdrop 0.5) brings to the
# f23 mix, on dev, before the augmented tree-1 ensemble arrives. (2) More augmented networks on the idle GPUs:
# six new seeds of the g4a family (806-811) and six networks of the v9h4 family (s2_g4k256_s600..605 + C).
set -e
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD OMP_NUM_THREADS=4
S="dev dev_uniform holdout test"; D="dev dev_uniform"
B="--data k256_v9g4_g4a --emb --cross --layers 3 --d 192 --heads 6 --cdrop 0.5"
rec() { case $(($1 % 3)) in 0) R="--epochs 25 --patience 8";; 1) R="--drop 0.2 --epochs 40 --patience 10";; 2) R="--lr 1e-3 --epochs 25 --patience 8";; esac; }
run() { rec $1; python -m dc.s2_train s2_g4d_s$1 --seed $1 $B --predict $S --dev $2 $R | grep --line-buffered -E 'best valid|Error'; }
(run 806 cuda:0; run 807 cuda:0; run 808 cuda:0) &
(run 809 cuda:1; run 810 cuda:1; run 811 cuda:1) &
(python -m dc.s2_reaug cuda:0 0.5 C s2_g4k256_s600 s2_g4k256_s601 s2_g4k256_s602 2>&1 | grep --line-buffered -E 'best valid|Error|Traceback') &
(python -m dc.s2_reaug cuda:1 0.5 C s2_g4k256_s603 s2_g4k256_s604 s2_g4k256_s605 2>&1 | grep --line-buffered -E 'best valid|Error|Traceback') &
t() { N=$1; shift; python -m dc.s2_mix $N "$@" --sets $D > /dev/null
  python -m dc.ens r_$N --ver v8 --models $N:1 --sets $D > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v2 title_only --sets $D > /dev/null
  echo "== $N = mix $* vs f23"; python -m dc.harness score c_$N --vs f23 | grep -E 'ALL|bootstrap'; }
t y_d1 s2_g4dA:1 s2_ens_m1n:2
t y_d2 s2_g4dA:1 s2_ens_m1n:1
t y_ad s2_g4dA:1 s2_g4aA:1 s2_ens_m1n:3
echo "G4 MIX CHECK DONE $(date -u +%H:%M:%S)"
wait
python -m dc.s2_avg s2_g4dA12 $(for i in 800 801 802 803 804 805 806 807 808 809 810 811; do echo s2_g4d_s$i; done) --sets $S > /dev/null
python -m dc.s2_avg s2_g4bC $(for i in 600 601 602 603 604 605; do echo s2_g4k256_s${i}C; done) --sets $S > /dev/null
echo "G4AUG2 DONE $(date -u +%H:%M:%S)"
