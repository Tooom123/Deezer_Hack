# Machine 1 (light): finalist candidates f15 = rank average of the listwise neural re-ranker of track S2 (4 seeds of
# s2_v2b) with the tree second pass m_lgb_v9s, title back-off run tb_v0 on title-only queries. Against f14c on dev.
set -e
S="dev dev_uniform holdout test"
NN="s2_v2b:1 s2_v2b_s1:1 s2_v2b_s2:1 s2_v2b_s3:1"
ls ../data/preds | grep -E '^s2_' | tr '\n' ' '; echo
for W in 2 4 8; do
  python -m dc.ens ens_f15w$W --ver v8 --models $NN m_lgb_v9s:$W --sets $S > /dev/null
  python -m dc.compose_run f15w$W ens_f15w$W tb_v0 title_only --sets $S > /dev/null
  echo "== f15w$W (4 seeds x1 + m_lgb_v9s x$W) vs f14c"; python -m dc.harness score f15w$W --vs f14c | grep -E 'ALL|bootstrap'
done
python -m dc.ens ens_f15n --ver v8 --models $NN --sets $S > /dev/null
python -m dc.compose_run f15n ens_f15n tb_v0 title_only --sets $S > /dev/null
echo "== f15n (4 seeds alone) vs f14c"; python -m dc.harness score f15n --vs f14c | grep -E 'ALL|bootstrap'
rsync -a ../data/runs/f15w2 ../data/runs/f15w4 ../data/runs/f15w8 ../data/runs/f15n relay:/vol/out/aws/runs/
echo "F15 SENT $(date -u +%H:%M:%S)"
