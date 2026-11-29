# S2 delivery gen 4 (machine 2, 1,000-candidate rows): s2_g4aA = raw mean of s2_g4a_s800..805; s2_ens_t2 = rank-
# position mix (dc.s2_mix) of s2_g4aA x1 and the machine-1 s2_ens (f22 blend) mapped onto these rows x2; check vs f22
set -e
cp /data/Deezer_Hack/data_challenge/dc/s2_*.py /data/t2/Deezer_Hack/data_challenge/dc/
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD OMP_NUM_THREADS=4
D="dev dev_uniform"
python -m dc.s2_avg s2_g4aA s2_g4a_s800 s2_g4a_s801 s2_g4a_s802 s2_g4a_s803 s2_g4a_s804 s2_g4a_s805 > /dev/null
python -m dc.s2_map ../data/s2/ens_m1 s2_ens_m1n --nan > /dev/null
t() { N=$1; shift; python -m dc.s2_mix $N "$@" > /dev/null
  python -m dc.ens r_$N --ver v8 --models $N:1 --sets $D > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v2 title_only --sets $D > /dev/null
  echo "== $N = mix $* vs f22"; python -m dc.harness score c_$N --vs f22 | grep -E 'ALL|bootstrap'; }
t x_e1 s2_g4aA:1 s2_ens_m1n:1
t s2_ens_t2 s2_g4aA:1 s2_ens_m1n:2
ls -la ../data/preds/s2_ens_t2/
echo "S2ENS7 DONE"
