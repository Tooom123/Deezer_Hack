# Machine 1 (light): finalist candidates f16 = the S2 listwise network (seed average) blended with the best tree second
# pass m_lgb_v9w (v9p + st + prf + tk), title back-off on title-only queries. Against f15w2 on dev.
#   NN list in $1 (default: the 4 seeds of s2_v2b), e.g. "s2_ens:4"
set -e
S="dev dev_uniform holdout test"
NN="${NNLIST:-s2_v2b:1 s2_v2b_s1:1 s2_v2b_s2:1 s2_v2b_s3:1}"
grep -E '== m9w vs' -A6 /data/logs/stack2.log | grep -E '==|ALL|bootstrap' | head -12
for W in 1 2 3; do
  python -m dc.ens ens_f16w$W --ver v8 --models $NN m_lgb_v9w:$W --sets $S > /dev/null
  python -m dc.compose_run f16w$W ens_f16w$W tb_v0 title_only --sets $S > /dev/null
  echo "== f16w$W (network + m_lgb_v9w x$W) vs f15w2"; python -m dc.harness score f16w$W --vs f15w2 | grep -E 'ALL|bootstrap'
done
python -m dc.ens ens_f16x --ver v8 --models $NN m_lgb_v9w:1 m_lgb_v9s:1 --sets $S > /dev/null
python -m dc.compose_run f16x ens_f16x tb_v0 title_only --sets $S > /dev/null
echo "== f16x (network + v9w + v9s) vs f15w2"; python -m dc.harness score f16x --vs f15w2 | grep -E 'ALL|bootstrap'
rsync -a ../data/runs/f16w1 ../data/runs/f16w2 ../data/runs/f16w3 ../data/runs/f16x relay:/vol/out/aws/runs/
echo "F16 SENT $(date -u +%H:%M:%S)"
