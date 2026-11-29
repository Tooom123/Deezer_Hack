# FINAL REFIT, machine 2 (1,000-candidate tree) — NOT TO BE LAUNCHED WITHOUT THE USER'S EXPLICIT AGREEMENT.
# Refits the augmented networks of this tree (12 of the g4a family, 6 of the v9h4 family: the components of f24) on
# rr_train + dev + dev_uniform, waits for machine 1's refitted ensemble on the hub, and rebuilds f24's mix for
# holdout and test only -> run f24R (title-only from $TB), sent to the hub. The gain is then measured once on
# holdout, f24R against f24 (scripts/finalist_refit.sh on the laptop).
set -e
TB=${TB:-tb_v2}
cp /data/Deezer_Hack/data_challenge/dc/s2_*.py /data/t2/Deezer_Hack/data_challenge/dc/
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD OMP_NUM_THREADS=4
grep -q extra_train dc/s2_train.py || { echo 'CODE NOT SYNCED'; exit 1; }
S="holdout test"
F='best valid|training queries from|Error|Traceback|No module'
(python -m dc.s2_retrain cuda:0 s2_g4d_s800 s2_g4d_s801 s2_g4d_s802 s2_g4d_s803 s2_g4d_s804 2>&1 | grep --line-buffered -E "$F") &
(python -m dc.s2_retrain cuda:1 s2_g4d_s805 s2_g4d_s806 s2_g4d_s807 s2_g4d_s808 s2_g4d_s809 2>&1 | grep --line-buffered -E "$F") &
(python -m dc.s2_retrain cuda:0 s2_g4d_s810 s2_g4d_s811 s2_g4k256_s600C s2_g4k256_s601C 2>&1 | grep --line-buffered -E "$F") &
(python -m dc.s2_retrain cuda:1 s2_g4k256_s602C s2_g4k256_s603C s2_g4k256_s604C s2_g4k256_s605C 2>&1 | grep --line-buffered -E "$F") &
wait
python -m dc.s2_avg s2_g4dA12R $(for i in 800 801 802 803 804 805 806 807 808 809 810 811; do echo s2_g4d_s${i}R; done) --sets $S > /dev/null
python -m dc.s2_avg s2_g4bCR $(for i in 600 601 602 603 604 605; do echo s2_g4k256_s${i}CR; done) --sets $S > /dev/null
echo "tree-2 refit done $(date -u +%H:%M:%S)"
until ssh -o ConnectTimeout=10 relay test -f /vol/out/aws/s2/ens_m1CR/test.npy; do sleep 30; done; sleep 20
mkdir -p ../data/s2/ens_m1CR; rsync -a relay:/vol/out/aws/s2/ens_m1CR/ ../data/s2/ens_m1CR/
python -m dc.s2_map ../data/s2/ens_m1CR s2_m1n_cR --nan --sets $S > /dev/null
python -m dc.s2_mix mx_c_b2R s2_g4dA12R:1 s2_g4bCR:1 s2_m1n_cR:2 --sets $S > /dev/null
python -m dc.ens ens_f24R --ver v8 --models mx_c_b2R:1 --sets $S > /dev/null
python -m dc.compose_run f24R ens_f24R $TB title_only --sets $S > /dev/null
for i in 1 2 3 4; do rsync -a ../data/runs/f24R relay:/vol/out/aws/runs/ && break; sleep 15; done
echo "REFIT DONE f24R $(date -u +%H:%M:%S)"
