# Machine 2, 1,000-candidate tree: the final mix with the wider tree-1 ensemble (ens_m1C2 = s2_ensC2: the augmented
# relevance-feedback family added, scripts/aws_reaug_ens2.sh) reported on these rows, against f24 on dev and
# dev_uniform. Waits for the job mixd (same mixes with the tree-1 ensemble of f24). Four sets written.
set -e
until grep -q 'MIXD DONE' /data/logs/mixd.log 2>/dev/null; do sleep 15; done
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD OMP_NUM_THREADS=8
S="dev dev_uniform holdout test"
mkdir -p ../data/s2/ens_m1C2; rsync -a relay:/vol/out/aws/s2/ens_m1C2/ ../data/s2/ens_m1C2/
python -m dc.s2_map ../data/s2/ens_m1C2 s2_m1n_c2 --nan --sets $S | tail -n 4
t() { N=$1; shift; python -m dc.s2_mix $N "$@" --sets $S > /dev/null
  python -m dc.ens r_$N --ver v8 --models $N:1 --sets dev dev_uniform > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v2 title_only --sets dev dev_uniform > /dev/null
  echo "== $N = mix $* vs f24"; python -m dc.harness score c_$N --vs f24 | grep -E 'ALL|bootstrap'; }
t me_a s2_g4dA18:1 s2_g4bC12:1 s2_m1n_c2:2
t me_c s2_g4dA18:2 s2_g4bC12:2 s2_m1n_c2:3
echo "MIXE DONE $(date -u +%H:%M:%S)"
