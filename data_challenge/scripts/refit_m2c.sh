# FINAL REFIT, machine 2: the last candidates, as soon as their parts exist (holdout and test only), sent to the hub.
#   f24Rx  = f24R's mix (scripts/refit_m2b.sh: g4a refitted, v9h4 family as in f24) with title-only from tb_v3x
#   f24Ry  = the complete refit: the antagonist's refitted v9h4 family (ant_g4bCR, job ant_rk) in the mix, tb_v3x
# tb_v3x = S5's title-only re-ranker with the learned scores as features (rr_train only), +0.0012 on the title-only
# scenario of holdout against tb_v2 (measured by the scout).
set -e
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD OMP_NUM_THREADS=8
S="holdout test"
[ -f ../data/runs/tb_v3x/test.parquet ] || rsync -a relay:/vol/out/aws/runs/tb_v3x ../data/runs/
until grep -q 'REFIT DONE f24R' /data/logs/rfm2b.log 2>/dev/null; do sleep 10; done
python -m dc.compose_run f24Rx ens_f24R tb_v3x title_only --sets $S > /dev/null
for i in 1 2 3; do rsync -a ../data/runs/f24Rx relay:/vol/out/aws/runs/ && break; sleep 10; done
echo "F24RX SENT $(date -u +%H:%M:%S)"
until [ -f ../data/preds/ant_g4bCR/test.npy ] && [ -f ../data/preds/ant_g4bCR/holdout.npy ]; do sleep 10; done; sleep 5
python -m dc.s2_mix mx_c_b2Ry s2_g4dA12R:1 ant_g4bCR:1 s2_m1n_cR:2 --sets $S > /dev/null
python -m dc.ens ens_f24Ry --ver v8 --models mx_c_b2Ry:1 --sets $S > /dev/null
python -m dc.compose_run f24Ry ens_f24Ry tb_v3x title_only --sets $S > /dev/null
for i in 1 2 3; do rsync -a ../data/runs/f24Ry relay:/vol/out/aws/runs/ && break; sleep 10; done
echo "F24RY SENT $(date -u +%H:%M:%S)"
