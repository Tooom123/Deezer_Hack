# S2 gen-4 blends with the machine-1 s2_ens via rank-position mixing tolerant to unmatched rows (dc.s2_mix), vs f22
set -e
cp /data/Deezer_Hack/data_challenge/dc/s2_*.py /data/t2/Deezer_Hack/data_challenge/dc/
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD OMP_NUM_THREADS=4
D="dev dev_uniform"
A=${A:-s2_g4aA}
python -m dc.s2_map ../data/s2/ens_m1 s2_ens_m1n --nan
t() { N=$1; shift; python -m dc.s2_mix x_$N "$@" > /dev/null
  python -m dc.ens r_$N --ver v8 --models x_$N:1 --sets $D > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v2 title_only --sets $D > /dev/null
  echo "== $N = mix $* vs f22"; python -m dc.harness score c_$N --vs f22 | grep -E 'ALL|bootstrap'; }
t mx1 $A:1 s2_ens_m1n:1
t mx2 $A:1 s2_ens_m1n:2
t mx3 $A:2 s2_ens_m1n:1
echo "S2EV4M DONE"
