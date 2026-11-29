# S2 gen 4 evaluation on machine 2 (1,000-candidate tree): mean of the finished g4 nets, blends with the gen-4 trees,
# runs composed with tb_v0, compared with f20 and c_u_ens (machine-1 runs pulled from the hub; runs are tree-free)
set -e
cp /data/Deezer_Hack/data_challenge/dc/s2_*.py /data/t2/Deezer_Hack/data_challenge/dc/
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD
S="dev dev_uniform"
rsync -a relay:/vol/out/aws/runs/tb_v0 relay:/vol/out/aws/runs/f20 relay:/vol/out/aws/runs/c_u_ens ../data/runs/
G4=""; for J in $(ls ../data/models/ | grep -E '^s2_g4k256_s[0-9]+\.json$' | sed 's/\.json//'); do [ -f ../data/preds/$J/test.npy ] && G4="$G4 $J"; done
echo "g4 nets:$G4"
python -m dc.s2_avg s2_g4A $G4 > /dev/null
T=""; for C in m_lgb_v9h4 m_lgb_v9g4; do [ -f ../data/preds/$C/dev_uniform.npy ] && { T=$C; break; }; done
echo "trees: $T"
t() { N=$1; shift; python -m dc.ens r_$N --ver v8 --models "$@" --sets $S > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v0 title_only --sets $S > /dev/null
  echo "== $N = $* vs f20"; python -m dc.harness score c_$N --vs f20 | grep -E 'ALL|bootstrap'
  echo "== $N vs c_u_ens"; python -m dc.harness score c_$N --vs c_u_ens | grep -E 'bootstrap'; }
t g4_a s2_g4A:1
[ -n "$T" ] && t g4_b s2_g4A:2 $T:1
[ -n "$T" ] && t g4_c s2_g4A:1 $T:1
mkdir -p ../data/s2/ens_m1; rsync -a relay:/vol/out/aws/s2/ens_m1/ ../data/s2/ens_m1/
python -m dc.s2_map ../data/s2/ens_m1 s2_ens_m1
t g4_m1 s2_ens_m1:1
t g4_d s2_g4A:1 s2_ens_m1:1
[ -n "$T" ] && t g4_e s2_g4A:2 s2_ens_m1:2 $T:1
echo "S2G4EVAL DONE"
