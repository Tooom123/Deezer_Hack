# S2: deliver preds/s2_ens = mean of the y nets listed in $Y, check s2_ens:2 + m_lgb_v9y:1 vs f17w3
set -e
S="dev dev_uniform"
Y="${Y:-s2_y_s0 s2_y_s1 s2_y_s2}"
python -m dc.s2_avg s2_ens $Y
python -m dc.ens r_f18y --ver v8 --models s2_ens:2 m_lgb_v9y:1 --sets $S > /dev/null
python -m dc.compose_run c_f18y r_f18y tb_v0 title_only --sets $S > /dev/null
echo "== s2_ens:2 + m_lgb_v9y:1 vs f17w3"; python -m dc.harness score c_f18y --vs f17w3 | grep -E 'ALL|bootstrap'
echo "S2ENS3 DONE"
