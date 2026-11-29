# S2: deliver preds/s2_ens = s2_w17 (raw mean of the 17 v9w nets) and check the recommended blend vs f17w3
set -e
S="dev dev_uniform"
python -m dc.s2_avg s2_ens s2_w17
python -m dc.ens r_f18 --ver v8 --models s2_ens:1 m_lgb_v9y:1 --sets $S > /dev/null
python -m dc.compose_run c_f18 r_f18 tb_v0 title_only --sets $S > /dev/null
echo "== s2_ens:1 + m_lgb_v9y:1 vs f17w3"; python -m dc.harness score c_f18 --vs f17w3 | grep -E 'ALL|bootstrap'
echo "S2ENS2 DONE"
