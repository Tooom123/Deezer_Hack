# S2: generation-2 nets (k256_v9h_h, first pass p1b) averaged as s2_hN, blends against f19 (title_only = tb_v0)
set -e
S="dev dev_uniform"
H=$(ls ../data/models/ | grep -E '^s2_h_s[0-9]+\.json$' | sed 's/\.json//' | tr '\n' ' ')
echo "h nets: $H"
python -m dc.s2_avg s2_hN $H > /dev/null
YC=$(ls ../data/models/ | grep -E '^s2_yc_s[0-9]+\.json$' | sed 's/\.json//' | tr '\n' ' ')
echo "yc nets: $YC"
python -m dc.s2_avg s2_ycN $YC > /dev/null
t() { N=$1; shift; python -m dc.ens r_$N --ver v8 --models "$@" --sets $S > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v0 title_only --sets $S > /dev/null
  echo "== $N = $* vs f19"; python -m dc.harness score c_$N --vs f19 | grep -E 'ALL|bootstrap'; }
t m_h s2_hN:1
t m_hu s2_hN:1 m_lgb_v9u:1
t m_hu2 s2_hN:2 m_lgb_v9u:1
t m_yc s2_ycN:1
t m_ycu2 s2_ycN:2 m_lgb_v9u:1
t m_hyc s2_hN:1 s2_ycN:1
t m_hycu s2_hN:1 s2_ycN:1 m_lgb_v9u:1
if [ -f ../data/preds/m_lgb_v9h/dev_uniform.npy ]; then
  t m_hh s2_hN:1 m_lgb_v9h:1
  t m_hh2 s2_hN:2 m_lgb_v9h:1
  t m_hyhu s2_hN:2 s2_y16:1 m_lgb_v9h:1 m_lgb_v9u:1
fi
echo "S2BL6 DONE"
