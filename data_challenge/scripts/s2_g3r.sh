# S2 gen 3 + 5 relevance-feedback scores (s1p5_ens, s1p10_ens, x_cknnp5_vote, x_cknnp5_item, s5_t1), raw + z:
# tensors k256_v9h3_g3r, 3 seeds paired with s2_g3_s500..502, per scenario
set -e
S="dev dev_uniform holdout test"
NN=$(grep 'extra scores:' /data/logs/s2_g3.log | head -1 | sed 's/extra scores://')
S2_K=256 S2_DEV=cuda:0 S2_VER=v9h3 S2_TAG=g3r S2_P1=p1c/lr S2_NN="$NN s1p5_ens s1p10_ens x_cknnp5_vote x_cknnp5_item s5_t1" python -m dc.s2_prep rr_train $S
B="--data k256_v9h3_g3r --emb --cross --layers 3 --d 192 --heads 6 --dev cuda:0 --predict $S"
python -m dc.s2_train s2_g3r_s500 --seed 500 $B --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_g3r_s501 --seed 501 $B --drop 0.2 --epochs 40 --patience 10 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_g3r_s502 --seed 502 $B --lr 1e-3 --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_avg s2_g3r3 s2_g3r_s500 s2_g3r_s501 s2_g3r_s502 > /dev/null
python -m dc.ens r_s2_g3r3 --ver v8 --models s2_g3r3:1 --sets dev dev_uniform > /dev/null
python -m dc.compose_run c_s2_g3r3 r_s2_g3r3 tb_v0 title_only --sets dev dev_uniform > /dev/null
echo "== g3 + relevance feedback (3 seeds) vs g3 (same seeds)"; python -m dc.harness score c_s2_g3r3 --vs c_s2_g3ref3 | grep -E 'ALL|bootstrap|Δ ='
echo "S2G3R DONE"
