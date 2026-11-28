# GPU machine (CPU): finalist candidates with the px block (m_lgb_v9p), against f12b (ready) and f11t (submitted f11
# rebuilt in this tree); runs sent back to the laptop through the relay.
set -e
S="dev dev_uniform holdout test"
python -m dc.ens ens_f13a --ver v8 --models m_lgb_v9p:3 m_lgb_v9a:1 m_lgb_v8:1 m_lgb_v8b:1 --sets $S > /dev/null
python -m dc.compose_run f13a ens_f13a ref_v0 title_only --sets $S > /dev/null
python -m dc.ens ens_f13b --ver v8 --models m_lgb_v9p:2 m_lgb_v9a:1 --sets $S > /dev/null
python -m dc.compose_run f13b ens_f13b ref_v0 title_only --sets $S > /dev/null
for R in m9p f13a f13b; do
  echo "== $R vs f12b"; python -m dc.harness score $R --vs f12b | grep -E 'ALL|bootstrap'
done
echo "== f13a vs f11t"; python -m dc.harness score f13a --vs f11t | grep -E 'ALL|bootstrap|title|notitle'
rsync -a ../data/runs/m9p ../data/runs/f13a ../data/runs/f13b relay:/vol/out/aws/runs/
echo SENT
