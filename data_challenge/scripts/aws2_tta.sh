# Machine 2 (GPUs), 1,000-candidate tree: test-time augmentation for the networks trained with candidate dropout
# (dc/s2_train.py --predict-only --tta M --tta-p P: scores averaged over M passes with candidates hidden + the full
# pass). No retraining: the six networks s2_g4d_s800..805 are re-predicted and their mean compared with the mean of
# their ordinary predictions, on dev and dev_uniform.   env M (default 6), P (default 0.5), SETS
set -e
M=${M:-6}; P=${P:-0.5}; S=${SETS:-"dev dev_uniform"}
cp /data/Deezer_Hack/data_challenge/dc/s2_*.py /data/t2/Deezer_Hack/data_challenge/dc/
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD OMP_NUM_THREADS=4
B="--data k256_v9g4_g4a --emb --cross --layers 3 --d 192 --heads 6 --predict-only --predict $S --tta $M --tta-p $P"
one() { python -m dc.s2_train s2_g4d_s$1 --seed $1 $B --dev $2 --pred-name s2_g4t_s$1 2>&1 | grep -iE 'error|Traceback' || true; }
(one 800 cuda:0; one 801 cuda:0; one 802 cuda:0) &
(one 803 cuda:1; one 804 cuda:1; one 805 cuda:1) &
wait
python -m dc.s2_avg s2_g4tA6 $(for i in 800 801 802 803 804 805; do echo s2_g4t_s$i; done) --sets $S > /dev/null
python -m dc.s2_avg s2_g4dA6 $(for i in 800 801 802 803 804 805; do echo s2_g4d_s$i; done) --sets $S > /dev/null
for N in s2_g4tA6 s2_g4dA6; do
  python -m dc.ens r_$N --ver v8 --models $N:1 --sets dev dev_uniform > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v2 title_only --sets dev dev_uniform > /dev/null
done
echo "== 6 networks predicted with $M masked passes (p $P) vs the same 6 predicted once"
python -m dc.harness score c_s2_g4tA6 --vs c_s2_g4dA6 | grep -E 'ALL|bootstrap'
echo "TTA DONE $(date -u +%H:%M:%S)"
