# Machine 1 (light): finalist candidates f14 = second pass (m_lgb_v9s) blended with the first-pass models, and the
# title back-off generator (run tb_v0) on title-only queries. Against f13a (best CSV so far) on dev; runs sent to the hub.
set -e
S="dev dev_uniform holdout test"
python -m dc.ens ens_f14a --ver v8 --models m_lgb_v9s:3 m_lgb_v9p:2 m_lgb_v9a:1 m_lgb_v8:1 m_lgb_v8b:1 --sets $S > /dev/null
python -m dc.compose_run f14a ens_f14a tb_v0 title_only --sets $S > /dev/null
python -m dc.ens ens_f14b --ver v8 --models m_lgb_v9s:2 m_lgb_v9p:1 --sets $S > /dev/null
python -m dc.compose_run f14b ens_f14b tb_v0 title_only --sets $S > /dev/null
python -m dc.compose_run f14c m_lgb_v9s tb_v0 title_only --sets $S > /dev/null
for R in f14a f14b f14c; do
  echo "== $R vs f13a"; python -m dc.harness score $R --vs f13a | grep -E 'ALL|bootstrap'
done
rsync -a ../data/runs/f14a ../data/runs/f14b ../data/runs/f14c ../data/runs/f13a relay:/vol/out/aws/runs/
echo "F14 SENT $(date -u +%H:%M:%S)"
