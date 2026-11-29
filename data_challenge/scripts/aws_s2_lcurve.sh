# Machine 1 (GPUs): learning curve of the S2 networks, to put a number on "more training queries" (the pending
# final-refit decision adds 20 %). Three generation-3 networks (seeds and recipes of s2_g3_s500..502) retrained on
# the first 48,500 rr_train queries instead of 97,000; same validation queries; nothing but rr_train is trained on.
#   c_s2_lc3 (half the queries, 3 nets) against c_s2_g3ref3 (all the queries, same 3 nets) on dev and dev_uniform
set -e
S="dev dev_uniform"
B="--data k256_v9h3_g3 --emb --cross --layers 3 --d 192 --heads 6 --predict $S --n-train 48500"
python -m dc.s2_train s2_lc_s500 --seed 500 $B --dev cuda:0 --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|training queries|Error' &
python -m dc.s2_train s2_lc_s501 --seed 501 $B --dev cuda:1 --drop 0.2 --epochs 40 --patience 10 | grep --line-buffered -E 'best valid|training queries|Error' &
python -m dc.s2_train s2_lc_s502 --seed 502 $B --dev cuda:0 --lr 1e-3 --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|training queries|Error' &
wait
grep -h 'best valid' /data/logs/s2_g3.log | head -3
python -m dc.s2_avg s2_lc3 s2_lc_s500 s2_lc_s501 s2_lc_s502 --sets $S > /dev/null
python -m dc.ens r_s2_lc3 --ver v8 --models s2_lc3:1 --sets $S > /dev/null
python -m dc.compose_run c_s2_lc3 r_s2_lc3 tb_v0 title_only --sets $S > /dev/null
echo "== 3 networks on 48,500 queries vs the same 3 on 97,000"; python -m dc.harness score c_s2_lc3 --vs c_s2_g3ref3 | grep -E 'ALL|bootstrap'
echo "LCURVE DONE $(date -u +%H:%M:%S)"
