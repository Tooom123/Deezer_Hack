# Machine 2, 1,000-candidate tree: the final mix with the wider families (job g4aug3: 18 + 12 augmented networks) and
# a small grid of weights, each mix compared with f24 on dev and dev_uniform (rank-position mix, dc/s2_mix.py).
# Predictions are written for the four sets, so any of these mixes can become a finalist (scripts/aws2_fin.sh).
set -e
until grep -q 'G4AUG3 DONE' /data/logs/g4aug3.log 2>/dev/null; do sleep 20; done
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD OMP_NUM_THREADS=8
S="dev dev_uniform holdout test"
t() { N=$1; shift; python -m dc.s2_mix $N "$@" --sets $S > /dev/null
  python -m dc.ens r_$N --ver v8 --models $N:1 --sets dev dev_uniform > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v2 title_only --sets dev dev_uniform > /dev/null
  echo "== $N = mix $* vs f24"; python -m dc.harness score c_$N --vs f24 | grep -E 'ALL|bootstrap'; }
t md_a s2_g4dA18:1 s2_g4bC12:1 s2_m1n_c:2
t md_b s2_g4dA18:1 s2_g4bC12:1 s2_m1n_c:1
t md_c s2_g4dA18:2 s2_g4bC12:2 s2_m1n_c:3
t md_d s2_g4dA18:2 s2_g4bC12:2 s2_m1n_c:4 m_lgb_v9h4:1
t md_e s2_g4dA18:1 s2_g4bC12:2 s2_m1n_c:3
echo "MIXD DONE $(date -u +%H:%M:%S)"
