# S2: y inputs + the explorer's 3 extra contrastive encoders (n10, last, noid; vote and item) -> k256_v9w_yc,
# 3 seeds with the same recipes/seeds as y_s0..s2 (valid and dev decide)
set -e
S="dev dev_uniform holdout test"
for V in x_cknn_vote_n10 x_cknn_item_n10 x_cknn_vote_last x_cknn_item_last x_cknn_vote_noid x_cknn_item_noid; do
  for i in $(seq 1 80); do
    n=0; for X in rr_train $S; do [ -f ../data/nn/$V/$X.npy ] && n=$((n+1)); done
    [ $n = 5 ] && break
    rsync -a relay:/vol/explore/nn/$V ../data/nn/ || true; sleep 30
  done
done
sleep 60; rsync -a relay:/vol/explore/nn/x_cknn_vote_n10 relay:/vol/explore/nn/x_cknn_item_n10 relay:/vol/explore/nn/x_cknn_vote_last relay:/vol/explore/nn/x_cknn_item_last relay:/vol/explore/nn/x_cknn_vote_noid relay:/vol/explore/nn/x_cknn_item_noid ../data/nn/
X="x_cknn_vote_n10 x_cknn_item_n10 x_cknn_vote_last x_cknn_item_last x_cknn_vote_noid x_cknn_item_noid"
S2_K=256 S2_DEV=cuda:0 S2_VER=v9w S2_TAG=yc S2_NN="s1_r1 s1_r3 x_cknn_vote x_cknn_item $X" python -m dc.s2_prep rr_train $S
B="--data k256_v9w_yc --emb --cross --layers 3 --d 192 --heads 6 --dev cuda:0 --predict $S"
python -m dc.s2_train s2_yc_s0 --seed 0 $B --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_yc_s1 --seed 1 $B --drop 0.2 --epochs 40 --patience 10 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_yc_s2 --seed 2 $B --lr 1e-3 --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_avg s2_yc3 s2_yc_s0 s2_yc_s1 s2_yc_s2 > /dev/null
python -m dc.ens r_yc3 --ver v8 --models s2_yc3:1 --sets dev dev_uniform > /dev/null
python -m dc.compose_run c_yc3 r_yc3 tb_v0 title_only --sets dev dev_uniform > /dev/null
python -m dc.ens r_y3b --ver v8 --models s2_y3:1 --sets dev dev_uniform > /dev/null
python -m dc.compose_run c_y3b r_y3b tb_v0 title_only --sets dev dev_uniform > /dev/null
echo "== yc3 alone vs y3 alone"; python -m dc.harness score c_yc3 --vs c_y3b | grep -E 'ALL|bootstrap'
echo "S2YC DONE"
