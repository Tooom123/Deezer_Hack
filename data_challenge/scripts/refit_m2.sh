# FINAL REFIT, machine 2 (1,000-candidate tree) — NOT TO BE LAUNCHED WITHOUT THE USER'S EXPLICIT AGREEMENT.
# Refits the six generation-4 networks of f23 on rr_train + dev + dev_uniform, waits for machine 1's refitted
# ensemble on the hub, and rebuilds f23's mix for holdout and test only -> run f23R (title-only from $TB), sent to the hub.
# The gain is then measured once on holdout, f23R against f23 (scripts/finalist_refit.sh on the laptop).
set -e
TB=${TB:-tb_v2}
cp /data/Deezer_Hack/data_challenge/dc/s2_*.py /data/t2/Deezer_Hack/data_challenge/dc/
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD OMP_NUM_THREADS=4
grep -q extra_train dc/s2_train.py || { echo 'CODE NOT SYNCED'; exit 1; }
S="holdout test"
python -m dc.s2_retrain cuda:0 s2_g4a_s800 s2_g4a_s801 s2_g4a_s802 2>&1 | grep --line-buffered -E 'best valid|training queries from|Error|Traceback' &
python -m dc.s2_retrain cuda:1 s2_g4a_s803 s2_g4a_s804 s2_g4a_s805 2>&1 | grep --line-buffered -E 'best valid|training queries from|Error|Traceback' &
wait
python -m dc.s2_avg s2_g4aAR $(for i in 800 801 802 803 804 805; do echo s2_g4a_s${i}R; done) --sets $S > /dev/null
echo "g4a refit done $(date -u +%H:%M:%S)"
until ssh -o ConnectTimeout=10 relay test -f /vol/out/aws/s2/ens_m1R/test.npy; do sleep 30; done; sleep 20
mkdir -p ../data/s2/ens_m1R; rsync -a relay:/vol/out/aws/s2/ens_m1R/ ../data/s2/ens_m1R/
python -m dc.s2_map ../data/s2/ens_m1R s2_ens_m1nR --nan --sets $S > /dev/null
python -m dc.s2_mix s2_ens_t2R s2_g4aAR:1 s2_ens_m1nR:2 --sets $S > /dev/null
[ -f ../data/runs/$TB/test.parquet ] || rsync -a relay:/vol/out/aws/runs/$TB ../data/runs/
python -m dc.ens ens_f23R --ver v8 --models s2_ens_t2R:1 --sets $S > /dev/null
python -m dc.compose_run f23R ens_f23R $TB title_only --sets $S > /dev/null
for i in 1 2 3 4; do rsync -a ../data/runs/f23R relay:/vol/out/aws/runs/ && break; sleep 15; done
echo "REFIT DONE f23R $(date -u +%H:%M:%S)"
