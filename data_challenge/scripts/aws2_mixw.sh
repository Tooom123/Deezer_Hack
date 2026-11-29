# Machine 2, 1,000-candidate tree: weights of the final mix with the scout's optimiser (dc/scout_mixw.py: same
# rank-position mix as dc/s2_mix.py, weights chosen on dev over a simplex grid, checked on dev_uniform, predictions
# for the four sets without reading the truth of holdout or test). Global weights, then weights by scenario.
# Each result is also scored as a run against f24 (title-only from tb_v2). Waits for the job mixd (wider families).
set -e
until grep -q 'MIXD DONE' /data/logs/mixd.log 2>/dev/null; do sleep 20; done
cp /data/Deezer_Hack/data_challenge/dc/scout_mixw.py /data/t2/Deezer_Hack/data_challenge/dc/
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD OMP_NUM_THREADS=8
M="s2_g4dA18 s2_g4bC12 s2_m1n_c m_lgb_v9h4"
sc() { python -m dc.ens r_$1 --ver v8 --models $1:1 --sets dev dev_uniform > /dev/null
  python -m dc.compose_run c_$1 r_$1 tb_v2 title_only --sets dev dev_uniform > /dev/null
  echo "== $1 vs f24"; python -m dc.harness score c_$1 --vs f24 | grep -E 'ALL|bootstrap'; }
python -m dc.scout_mixw mw_g --models $M --by global --step 0.125 --ref 1 1 2 0 2>&1 | grep -E 'best global|alone|top 5|CHECK|chosen vs|best global vs|DONE|rror'
sc mw_g
python -m dc.scout_mixw mw_s --models $M --by scen --step 0.25 --ref 1 1 2 0 2>&1 | grep -E 'cell|CHECK|chosen vs|DONE|rror'
sc mw_s
echo "MIXW DONE $(date -u +%H:%M:%S)"
