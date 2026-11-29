# S2 gen 3 + final S1 ensemble (s1_ens18) + x_cknn_ens12 vote/item + scv + s1_ens12: tensors k256_v9h3_g3t,
# 3 seeds with the seeds/recipes of s2_g3_s500..502 (paired comparison), then 3 more seeds on GPU 0
set -e
S="dev dev_uniform holdout test"
[ -f ../data/nn/s1_ens18/test.npy ] || rsync -a relay:/vol/out/aws/nn/s1_ens18 ../data/nn/
NN=$(grep 'extra scores:' /data/logs/s2_g3.log | head -1 | sed 's/extra scores://')
echo "extra scores:$NN s1_ens12 scv s1_ens18 x_cknn_ens12_vote x_cknn_ens12_item"
S2_K=256 S2_DEV=cuda:1 S2_VER=v9h3 S2_TAG=g3t S2_P1=p1c/lr S2_NN="$NN s1_ens12 scv s1_ens18 x_cknn_ens12_vote x_cknn_ens12_item" python -m dc.s2_prep rr_train $S
B="--data k256_v9h3_g3t --emb --cross --layers 3 --d 192 --heads 6 --predict $S"
python -m dc.s2_train s2_g3t_s500 --seed 500 $B --dev cuda:1 --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error' &
python -m dc.s2_train s2_g3t_s501 --seed 501 $B --dev cuda:0 --drop 0.2 --epochs 40 --patience 10 | grep --line-buffered -E 'best valid|Error'
wait
python -m dc.s2_train s2_g3t_s502 --seed 502 $B --dev cuda:1 --lr 1e-3 --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_avg s2_g3t3 s2_g3t_s500 s2_g3t_s501 s2_g3t_s502 > /dev/null
for M in s2_g3t3 s2_g3ref3; do
  python -m dc.ens r_$M --ver v8 --models $M:1 --sets dev dev_uniform > /dev/null
  python -m dc.compose_run c_$M r_$M tb_v0 title_only --sets dev dev_uniform > /dev/null
done
echo "== g3t (3 seeds) vs g3 (same seeds)"; python -m dc.harness score c_s2_g3t3 --vs c_s2_g3ref3 | grep -E 'ALL|bootstrap'
echo "S2G3T DONE"
