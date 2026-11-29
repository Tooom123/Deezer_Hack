# S2 gen 3 + ste_row (semantic title vote, raw + z in the query): tensors k256_v9h3_g3e, 3 seeds paired with
# s2_g3_s500..502, comparison per scenario
set -e
S="dev dev_uniform holdout test"
NN=$(grep 'extra scores:' /data/logs/s2_g3.log | head -1 | sed 's/extra scores://')
echo "extra scores:$NN ste_row"
S2_K=256 S2_DEV=cuda:0 S2_VER=v9h3 S2_TAG=g3e S2_P1=p1c/lr S2_NN="$NN ste_row" python -m dc.s2_prep rr_train $S
B="--data k256_v9h3_g3e --emb --cross --layers 3 --d 192 --heads 6 --dev cuda:0 --predict $S"
python -m dc.s2_train s2_g3e_s500 --seed 500 $B --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_g3e_s501 --seed 501 $B --drop 0.2 --epochs 40 --patience 10 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_g3e_s502 --seed 502 $B --lr 1e-3 --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_avg s2_g3e3 s2_g3e_s500 s2_g3e_s501 s2_g3e_s502 > /dev/null
python -m dc.ens r_s2_g3e3 --ver v8 --models s2_g3e3:1 --sets dev dev_uniform > /dev/null
python -m dc.compose_run c_s2_g3e3 r_s2_g3e3 tb_v0 title_only --sets dev dev_uniform > /dev/null
echo "== g3 + ste_row (3 seeds) vs g3 (same seeds)"; python -m dc.harness score c_s2_g3e3 --vs c_s2_g3ref3 | grep -E 'ALL|bootstrap|Δ ='
echo "S2G3E DONE"
