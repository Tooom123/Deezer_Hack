# S2: blends against the finalist f15w2 (title_only from tb_v0 everywhere). p19 = mean of the 19 v9p nets.
set -e
S="dev dev_uniform"
python -m dc.s2_avg s2_p19 s2_v2b s2_v2b_s1 s2_v2b_s2 s2_v2b_s3 s2_v3a s2_v3b s2_v3c s2_v4 s2_v3a_s11 s2_v3a_s12 s2_v3a_s13 s2_v3a_s14 s2_v4_s21 s2_v4_s22 s2_v4_s23 s2_v3b_s31 s2_v3b_s32 s2_v3b_s33 s2_v3b_s34 > /dev/null
t() { N=$1; shift; python -m dc.ens r_$N --ver v8 --models "$@" --sets $S > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v0 title_only --sets $S > /dev/null
  echo "== $N = $* vs f15w2"; python -m dc.harness score c_$N --vs f15w2 | grep -E 'ALL|bootstrap'; }
t e_p19 s2_p19:1
t e_w2 s2_w2:1
t e_p19s s2_p19:2 m_lgb_v9s:1
t e_w2s s2_w2:2 m_lgb_v9s:1
t e_w2w s2_w2:2 m_lgb_v9w:1
t e_w2p19s s2_w2:2 s2_p19:1 m_lgb_v9s:1
t e_w2p19 s2_w2:1 s2_p19:1
echo "S2BL2 DONE"
