# S2: re-predict the 17 v9w nets (clean files), average them (s2_w17), blends against f17w3 (title_only = tb_v0)
set -e
S="dev dev_uniform"
W="s2_w_s0 s2_w_s1 s2_w_s2 s2_w_s3 s2_w_s4 s2_w_s5 s2_w_s6 s2_w_s7 s2_w_s8 s2_w_s9 s2_w_s10 s2_w_s11 s2_w_s12 s2_w_s14 s2_w_s15 s2_w_s16 s2_w_s17"
python -m dc.s2_repred cuda:0 $W 2>&1 | grep --line-buffered -E 'Error|Traceback' || true
python -m dc.s2_avg s2_w17 $W > /dev/null
t() { N=$1; shift; python -m dc.ens r_$N --ver v8 --models "$@" --sets $S > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v0 title_only --sets $S > /dev/null
  echo "== $N = $* vs f17w3"; python -m dc.harness score c_$N --vs f17w3 | grep -E 'ALL|bootstrap'; }
t g_w17 s2_w17:1
t g_w17y1 s2_w17:1 m_lgb_v9y:1
t g_w17y05 s2_w17:2 m_lgb_v9y:1
t g_w17p19y s2_w17:2 s2_p19:1 m_lgb_v9y:2
t g_w17p19 s2_w17:2 s2_p19:1
echo "S2BL3 DONE"
