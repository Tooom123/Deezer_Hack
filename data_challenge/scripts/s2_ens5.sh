# S2: s2_ens refresh with all gen-2 nets (12) and all yc nets (9); extra checks with weights and with s2_y16
export H="s2_h_s300 s2_h_s301 s2_h_s302 s2_h_s303 s2_h_s304 s2_h_s305 s2_h_s306 s2_h_s307 s2_h_s308 s2_h_s309 s2_h_s310 s2_h_s311"
export YC="s2_yc_s0 s2_yc_s1 s2_yc_s2 s2_yc_s3 s2_yc_s4 s2_yc_s5 s2_yc_s6 s2_yc_s7 s2_yc_s8"
bash scripts/s2_ens4.sh
S="dev dev_uniform"
t() { N=$1; shift; python -m dc.ens r_$N --ver v8 --models "$@" --sets $S > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v0 title_only --sets $S > /dev/null
  echo "== $N = $* vs f19"; python -m dc.harness score c_$N --vs f19 | grep -E 'ALL|bootstrap'; }
t o_h2yc s2_hA:2 s2_ycA:1
t o_hycy s2_hA:2 s2_ycA:2 s2_y16:1
t o_hycv s2_hA:2 s2_ycA:2 m_lgb_v9h:1
echo "S2ENS5 DONE"
