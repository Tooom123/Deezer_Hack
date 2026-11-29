# S2 delivery gen 3: s2_g3B = raw mean of the 12 g3 nets + 3 g3s nets (+ scv, s1_ens12); s2_ens = rank average
# s2_g3B:2 s2_hA:1 s2_ycA:1 m_lgb_v9h3:1 (trees included, so the final run is s2_ens alone); checks vs f20
set -e
S="dev dev_uniform"
G3="s2_g3_s500 s2_g3_s501 s2_g3_s502 s2_g3_s503 s2_g3_s504 s2_g3_s505 s2_g3_s506 s2_g3_s507 s2_g3_s508 s2_g3_s509 s2_g3_s510 s2_g3_s511 s2_g3s_s500 s2_g3s_s501 s2_g3s_s502"
python -m dc.s2_avg s2_g3B $G3 > /dev/null
t() { N=$1; shift; python -m dc.ens r_$N --ver v8 --models "$@" --sets $S > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v0 title_only --sets $S > /dev/null
  echo "== $N = $* vs f20"; python -m dc.harness score c_$N --vs f20 | grep -E 'ALL|bootstrap'; }
t u_a s2_g3B:2 s2_hA:1 s2_ycA:1
t u_b s2_g3B:2 s2_hA:1 s2_ycA:1 m_lgb_v9h3:1
t u_c s2_g3B:2 s2_hA:1 s2_ycA:1 m_lgb_v9h3:2
python -m dc.s2_avg s2_ens --rank s2_g3B:2 s2_hA:1 s2_ycA:1 m_lgb_v9h3:1
t u_ens s2_ens:1
echo "S2ENS6 DONE"
