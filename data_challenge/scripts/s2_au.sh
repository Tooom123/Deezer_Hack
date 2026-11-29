# S2: audio block (extra/au, 10 columns) added to the gen-2 inputs; 2 seeds with the seeds/recipes of s2_h_s300/s301
set -e
grep -q RAWB dc/s2_prep.py || { echo 'CODE NOT SYNCED'; exit 1; }
S="dev dev_uniform holdout test"
ls ../data/extra/au/
NN="s1_r1 s1_r3 s1_r5 s1_r6 s1_f0_1 s1_g1_1 x_cknn_vote_n10 x_cknn_item_n10 x_cknn_vote_last x_cknn_item_last x_cknn_vote_noid x_cknn_item_noid"
S2_K=256 S2_DEV=cuda:0 S2_VER=v9h S2_TAG=ha S2_P1=p1b/lr S2_NN="$NN" S2_RAW=au python -m dc.s2_prep rr_train $S
B="--data k256_v9h_ha --emb --cross --layers 3 --d 192 --heads 6 --dev cuda:0 --predict $S"
python -m dc.s2_train s2_ha_s300 --seed 300 $B --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_ha_s301 --seed 301 $B --drop 0.2 --epochs 40 --patience 10 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_avg s2_ha2 s2_ha_s300 s2_ha_s301 > /dev/null
python -m dc.s2_avg s2_h2ref s2_h_s300 s2_h_s301 > /dev/null
for M in s2_ha2 s2_h2ref; do
  python -m dc.ens r_$M --ver v8 --models $M:1 --sets dev dev_uniform > /dev/null
  python -m dc.compose_run c_$M r_$M tb_v0 title_only --sets dev dev_uniform > /dev/null
done
echo "== audio (2 seeds) vs same without audio"; python -m dc.harness score c_s2_ha2 --vs c_s2_h2ref | grep -E 'ALL|bootstrap'
echo "S2AU DONE"
