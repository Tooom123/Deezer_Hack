# S2: generation-3 nets (s2_g3_*) averaged as s2_g3A (frozen list in $G3 or every finished one), blends vs f20
set -e
S="dev dev_uniform"
if [ -z "$G3" ]; then
  G3=""; for J in $(ls ../data/models/ | grep -E '^s2_g3_s[0-9]+\.json$' | sed 's/\.json//'); do [ -f ../data/preds/$J/test.npy ] && G3="$G3 $J"; done
fi
echo "g3 nets:$G3"
python -m dc.s2_avg s2_g3A $G3 > /dev/null
t() { N=$1; shift; python -m dc.ens r_$N --ver v8 --models "$@" --sets $S > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v0 title_only --sets $S > /dev/null
  echo "== $N = $* vs f20"; python -m dc.harness score c_$N --vs f20 | grep -E 'ALL|bootstrap'; }
t q_g3 s2_g3A:1
t q_g3hyc s2_g3A:1 s2_hA:1 s2_ycA:1
t q_g3x2 s2_g3A:2 s2_hA:1 s2_ycA:1
t q_g3e s2_g3A:1 s2_ens:1
[ -f ../data/preds/m_lgb_v9h3/dev_uniform.npy ] && t q_g3hycT s2_g3A:2 s2_hA:1 s2_ycA:1 m_lgb_v9h3:1
echo "S2BL7 DONE"
