# S2: blends of the y nets (v9w + s1 + cknn scores) against f17w3 (title_only = tb_v0)
set -e
S="dev dev_uniform"
Y="${Y:-s2_y_s0 s2_y_s1 s2_y_s2}"
python -m dc.s2_avg s2_yN $Y > /dev/null
t() { N=$1; shift; python -m dc.ens r_$N --ver v8 --models "$@" --sets $S > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v0 title_only --sets $S > /dev/null
  echo "== $N = $* vs f17w3"; python -m dc.harness score c_$N --vs f17w3 | grep -E 'ALL|bootstrap'; }
t h_y s2_yN:1
t h_yt1 s2_yN:1 m_lgb_v9y:1
t h_yt05 s2_yN:2 m_lgb_v9y:1
t h_yt03 s2_yN:3 m_lgb_v9y:1
t h_ywt s2_yN:2 s2_w17:1 m_lgb_v9y:1
echo "S2BL4 DONE"
