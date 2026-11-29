# S2: deliver preds/s2_ens = rank average (1:1) of s2_hA (gen-2 nets, k256_v9h_h) and s2_ycA (k256_v9w_yc nets);
# net lists frozen here; check s2_ens alone and s2_ens:2 + m_lgb_v9u:1 vs f19
set -e
S="dev dev_uniform"
python -m dc.s2_avg s2_hA ${H:-s2_h_s300 s2_h_s301 s2_h_s306} > /dev/null
python -m dc.s2_avg s2_ycA ${YC:-s2_yc_s0 s2_yc_s1 s2_yc_s2 s2_yc_s3 s2_yc_s4 s2_yc_s5 s2_yc_s6} > /dev/null
python -m dc.s2_avg s2_ens --rank s2_hA:1 s2_ycA:1
t() { N=$1; shift; python -m dc.ens r_$N --ver v8 --models "$@" --sets $S > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v0 title_only --sets $S > /dev/null
  echo "== $N = $* vs f19"; python -m dc.harness score c_$N --vs f19 | grep -E 'ALL|bootstrap'; }
t n_ens s2_ens:1
t n_ensu s2_ens:2 m_lgb_v9u:1
echo "S2ENS4 DONE"
