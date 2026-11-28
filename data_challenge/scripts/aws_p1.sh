# GPU machine (CPU): the submitted blend f11 rebuilt inside this tree (f11t = m_lgb_v8 + m_lgb_v8b on this tree's own
# rows), then the v9a candidates against it; runs and predictions sent back to the laptop through the relay (/out/aws).
set -e
S="dev dev_uniform holdout test"
python -m dc.ens ens_f11t --ver v8 --models m_lgb_v8:1 m_lgb_v8b:1 --sets $S > /dev/null
python -m dc.compose_run f11t ens_f11t ref_v0 title_only --sets $S > /dev/null
python -m dc.ens ens_f12b --ver v8 --models m_lgb_v9a:2 m_lgb_v8:1 m_lgb_v8b:1 --sets $S > /dev/null
python -m dc.compose_run f12b ens_f12b ref_v0 title_only --sets $S > /dev/null
for R in m9a f12b; do
  echo "== $R vs f11t"
  python -m dc.harness score $R --vs f11t | grep -E 'ALL|bootstrap|title|notitle'
done
ssh relay 'mkdir -p /vol/out/aws/runs /vol/out/aws/preds /vol/out/aws/models'
rsync -a ../data/runs/m9a ../data/runs/f12b ../data/runs/f11t ../data/runs/m8b ../data/runs/ref_v0 relay:/vol/out/aws/runs/
rsync -a ../data/models/m_lgb_v9a.* relay:/vol/out/aws/models/
echo SENT
