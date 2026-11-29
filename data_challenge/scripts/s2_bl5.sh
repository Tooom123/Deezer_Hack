# S2: 16 y-type nets averaged (s2_y16), blends with m_lgb_v9u against f19 (title_only = tb_v0)
set -e
S="dev dev_uniform"
Y="s2_y_s0 s2_y_s1 s2_y_s2 s2_y_s3 s2_y_s4 s2_y_s5 s2_y_s6 s2_y_s7 s2_y_s9 s2_y_s10 s2_y_s11 s2_y_s12 s2_y_s13 s2_yv_s0 s2_yv_s1 s2_yv_s2"
python -m dc.s2_avg s2_y16 $Y > /dev/null
t() { N=$1; shift; python -m dc.ens r_$N --ver v8 --models "$@" --sets $S > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v0 title_only --sets $S > /dev/null
  echo "== $N = $* vs f19"; python -m dc.harness score c_$N --vs f19 | grep -E 'ALL|bootstrap'; }
t k_y16 s2_y16:1
t k_y16u1 s2_y16:1 m_lgb_v9u:1
t k_y16u05 s2_y16:2 m_lgb_v9u:1
t k_y16u2 s2_y16:2 m_lgb_v9u:3
t k_y16u1y s2_y16:2 m_lgb_v9u:2 m_lgb_v9y:1
echo "S2BL5 DONE"
