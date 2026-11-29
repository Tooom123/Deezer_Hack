# FINAL REFIT, machine 2, assembly without the v9h4 family (its two refit streams of job rfm2 ran out of GPU memory:
# three trainings per GPU do not fit with the extra queries; there is no time left to rerun them). Waits for the 12
# refitted g4a networks of rfm2 and for machine 1's refitted ensemble, then rebuilds f24's mix for holdout and test
# with the v9h4 family as in f24 (s2_g4bC): mx_c_b2R = s2_g4dA12R x1 + s2_g4bC x1 + s2_m1n_cR x2 -> run f24R.
set -e
TB=${TB:-tb_v2}
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD OMP_NUM_THREADS=8
S="holdout test"
for i in 800 801 802 803 804 805 806 807 808 809 810 811; do until [ -f ../data/preds/s2_g4d_s${i}R/test.npy ]; do sleep 15; done; done; sleep 10
python -m dc.s2_avg s2_g4dA12R $(for i in 800 801 802 803 804 805 806 807 808 809 810 811; do echo s2_g4d_s${i}R; done) --sets $S > /dev/null
echo "g4a refit averaged $(date -u +%H:%M:%S)"
until ssh -o ConnectTimeout=10 relay test -f /vol/out/aws/s2/ens_m1CR/test.npy; do sleep 20; done; sleep 15
mkdir -p ../data/s2/ens_m1CR; rsync -a relay:/vol/out/aws/s2/ens_m1CR/ ../data/s2/ens_m1CR/
python -m dc.s2_map ../data/s2/ens_m1CR s2_m1n_cR --nan --sets $S | tail -n 2
python -m dc.s2_mix mx_c_b2R s2_g4dA12R:1 s2_g4bC:1 s2_m1n_cR:2 --sets $S > /dev/null
[ -f ../data/runs/$TB/test.parquet ] || rsync -a relay:/vol/out/aws/runs/$TB ../data/runs/
python -m dc.ens ens_f24R --ver v8 --models mx_c_b2R:1 --sets $S > /dev/null
python -m dc.compose_run f24R ens_f24R $TB title_only --sets $S > /dev/null
for i in 1 2 3 4; do rsync -a ../data/runs/f24R relay:/vol/out/aws/runs/ && break; sleep 15; done
echo "REFIT DONE f24R $(date -u +%H:%M:%S)"
