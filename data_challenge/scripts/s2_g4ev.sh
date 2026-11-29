# S2 gen-4 evaluation (machine 2): average of the finished nets named $P* (-> preds/${P}A), blends with the machine-1
# s2_ens mapped onto these rows (s2_ens_m1) and the t2 trees, composed with tb_v2, vs f22. Usage: P=s2_g4a_s bash ...
set -e
cp /data/Deezer_Hack/data_challenge/dc/s2_*.py /data/t2/Deezer_Hack/data_challenge/dc/
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD OMP_NUM_THREADS=4
D="dev dev_uniform"
rsync -a relay:/vol/out/aws/runs/tb_v2 relay:/vol/out/aws/runs/f22 ../data/runs/
NETS=""; for J in $(ls ../data/models/ | grep -E "^${P}[0-9]+\.json$" | sed 's/\.json//'); do [ -f ../data/preds/$J/test.npy ] && NETS="$NETS $J"; done
A=${P%_s}A
echo "$A =$NETS"
python -m dc.s2_avg $A $NETS > /dev/null
t() { N=$1; shift; python -m dc.ens r_$N --ver v8 --models "$@" --sets $D > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v2 title_only --sets $D > /dev/null
  echo "== $N = $* vs f22"; python -m dc.harness score c_$N --vs f22 | grep -E 'ALL|bootstrap'; }
t ${A}_1 $A:1
t ${A}_2 $A:1 s2_ens_m1:1
t ${A}_3 $A:1 s2_ens_m1:2
t ${A}_4 $A:2 s2_ens_m1:1
for T in m_lgb_v9h4 m_lgb_v9g4; do [ -f ../data/preds/$T/dev_uniform.npy ] && { t ${A}_5 $A:2 s2_ens_m1:2 $T:1; break; }; done
echo "S2G4EV DONE"
