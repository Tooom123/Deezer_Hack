# S2 gen-4 families blended (rank-position mix) with the machine-1 ensemble, vs f23 (title_only = tb_v2), machine 2
set -e
cp /data/Deezer_Hack/data_challenge/dc/s2_*.py /data/t2/Deezer_Hack/data_challenge/dc/
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD OMP_NUM_THREADS=4
D="dev dev_uniform"
[ -d ../data/runs/f23 ] || rsync -a relay:/vol/out/aws/runs/f23 ../data/runs/ || true
fam() { L=""; for J in $(ls ../data/models/ | grep -E "^$1[0-9]+\.json$" | sed 's/\.json//'); do [ -f ../data/preds/$J/test.npy ] && L="$L $J"; done
  echo "$2 =$L"; [ -n "$L" ] && python -m dc.s2_avg $2 $L > /dev/null; }
fam s2_g4a_s s2_g4aA; fam s2_g4k256_s s2_g4bA; fam s2_g4r_s s2_g4rA; fam s2_g4a384_s s2_g4kA
t() { N=$1; shift; python -m dc.s2_mix $N "$@" > /dev/null
  python -m dc.ens r_$N --ver v8 --models $N:1 --sets $D > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v2 title_only --sets $D > /dev/null
  echo "== $N = mix $* vs f23"; python -m dc.harness score c_$N --vs f23 | grep -E 'ALL|bootstrap'; }
has() { [ -f ../data/preds/$1/dev.npy ]; }
t y_ref s2_g4aA:1 s2_ens_m1n:2
has s2_g4bA && t y_b s2_g4aA:1 s2_g4bA:1 s2_ens_m1n:2
has s2_g4bA && t y_b2 s2_g4aA:1 s2_g4bA:1 s2_ens_m1n:1
has s2_g4rA && has s2_g4bA && t y_br s2_g4aA:1 s2_g4bA:1 s2_g4rA:1 s2_ens_m1n:2
has s2_g4kA && t y_k s2_g4aA:1 s2_g4kA:1 s2_ens_m1n:2
has m_lgb_v9h4 && t y_t s2_g4aA:2 s2_ens_m1n:4 m_lgb_v9h4:1
has m_lgb_v9h4 && t y_t2 s2_g4aA:1 s2_ens_m1n:2 m_lgb_v9h4:1
has m_lgb_v9h4 && has s2_g4bA && t y_bt s2_g4aA:1 s2_g4bA:1 s2_ens_m1n:3 m_lgb_v9h4:1
t y_all s2_g4aA:1 s2_g4bA:1 s2_g4rA:1 s2_g4kA:1 s2_ens_m1n:4
t y_all2 s2_g4aA:1 s2_g4bA:1 s2_g4rA:1 s2_g4kA:1 s2_ens_m1n:2
t y_all3 s2_g4aA:1 s2_g4bA:1 s2_g4rA:1 s2_g4kA:1 s2_ens_m1n:8
echo "S2EV5 DONE"
