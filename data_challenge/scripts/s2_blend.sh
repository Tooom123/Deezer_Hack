# S2: average every finished S2 net listed in $NETS into preds/$OUT (all four sets), then the dev numbers of the
# average alone and of rank-average blends with the tree models (weights NN:trees).
set -e
OUT=${OUT:-s2_ens}
python -m dc.s2_avg $OUT $NETS > /dev/null
S="dev dev_uniform"
sc() { python -m dc.compose_run c_$1 r_$1 ref_v0 title_only --sets $S > /dev/null; echo "== $1 vs ${2:-m9p}"; python -m dc.harness score c_$1 --vs ${2:-m9p} | grep -E 'ALL|bootstrap'; }
python -m dc.ens r_$OUT --ver v8 --models $OUT:1 --sets $S > /dev/null; sc $OUT
for W in 2 3; do
  python -m dc.ens r_${OUT}_p$W --ver v8 --models $OUT:$W m_lgb_v9p:1 --sets $S > /dev/null; sc ${OUT}_p$W
  python -m dc.ens r_${OUT}_s$W --ver v8 --models $OUT:$W m_lgb_v9s:1 --sets $S > /dev/null; sc ${OUT}_s$W
done
python -m dc.ens r_${OUT}_sp --ver v8 --models $OUT:3 m_lgb_v9s:1 m_lgb_v9p:1 --sets $S > /dev/null; sc ${OUT}_sp
python -m dc.ens r_v9s_only --ver v8 --models m_lgb_v9s:1 --sets $S > /dev/null
python -m dc.compose_run c_v9s_only r_v9s_only ref_v0 title_only --sets $S > /dev/null
echo "== ${OUT}_s2 vs v9s alone"; python -m dc.harness score c_${OUT}_s2 --vs c_v9s_only | grep -E 'ALL|bootstrap'
echo "S2BLEND DONE"
