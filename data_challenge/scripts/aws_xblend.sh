# Machine 1 (light, 1 process): the explorer's class-dependent blend (dc/x_blend_class.py) on the components of f20.
# Weights are picked on dev, so dev is optimistic: the lines that count are dev_uniform, then holdout (one opening,
# by the orchestrator, only if dev_uniform shows a real gain).
#   xba = the two network families of f20 (s2_hA, s2_ycA) + trees m_lgb_v9u, weights by class
#   xbb = the same, weights by class x scenario
# x_blend_class writes scores per row (preds/); dc.ens turns them into a run, compose_run adds the title-only queries.
set -e
S="dev dev_uniform holdout test"
for V in "a class" "b class_scen"; do
  set -- $V
  python -m dc.x_blend_class xb_$1 --models s2_hA s2_ycA m_lgb_v9u --by $2 --step 0.1 --ver v8 --sets $S | tail -n 22
  python -m dc.ens ens_xb$1 --ver v8 --models xb_$1:1 --sets $S > /dev/null
  python -m dc.compose_run xb$1 ens_xb$1 tb_v0 title_only --sets $S > /dev/null
  echo "== xb$1 (blend by $2: two network families + trees) vs f20"; python -m dc.harness score xb$1 --vs f20 | grep -E 'ALL|bootstrap|rand'
done
echo "XBLEND DONE $(date -u +%H:%M:%S)"
