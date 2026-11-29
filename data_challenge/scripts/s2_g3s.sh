# S2 generation 3 + scv (Mult-VAE) and s1_ens12 as extra dense inputs: waits for nn/scv and the g3 tensors, builds
# k256_v9h3_g3s, 3 seeds with the seeds/recipes of s2_g3_s500..502, paired comparison against them.
set -e
S="dev dev_uniform holdout test"
until grep -q 'SCV AVG DONE' /data/logs/scvavg.log 2>/dev/null && grep -q 's2_prep\] test:' /data/logs/s2_g3.log; do sleep 30; done
NN=$(grep 'extra scores:' /data/logs/s2_g3.log | head -1 | sed 's/extra scores://')
echo "extra scores:$NN s1_ens12 scv"
S2_K=256 S2_DEV=cuda:0 S2_VER=v9h3 S2_TAG=g3s S2_P1=p1c/lr S2_NN="$NN s1_ens12 scv" python -m dc.s2_prep rr_train $S
B="--data k256_v9h3_g3s --emb --cross --layers 3 --d 192 --heads 6 --dev cuda:0 --predict $S"
python -m dc.s2_train s2_g3s_s500 --seed 500 $B --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_g3s_s501 --seed 501 $B --drop 0.2 --epochs 40 --patience 10 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_g3s_s502 --seed 502 $B --lr 1e-3 --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
until [ -f ../data/models/s2_g3_s502.json ] && [ -f ../data/preds/s2_g3_s502/test.npy ]; do sleep 20; done; sleep 20
python -m dc.s2_avg s2_g3s3 s2_g3s_s500 s2_g3s_s501 s2_g3s_s502 > /dev/null
python -m dc.s2_avg s2_g3ref3 s2_g3_s500 s2_g3_s501 s2_g3_s502 > /dev/null
for M in s2_g3s3 s2_g3ref3; do
  python -m dc.ens r_$M --ver v8 --models $M:1 --sets dev dev_uniform > /dev/null
  python -m dc.compose_run c_$M r_$M tb_v0 title_only --sets dev dev_uniform > /dev/null
done
echo "== g3 + scv + s1_ens12 (3 seeds) vs g3 (same seeds)"; python -m dc.harness score c_s2_g3s3 --vs c_s2_g3ref3 | grep -E 'ALL|bootstrap'
echo "== g3 (3) vs f20"; python -m dc.harness score c_s2_g3ref3 --vs f20 | grep -E 'ALL|bootstrap'
echo "S2G3S DONE"
