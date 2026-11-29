# Machine 2, 1,000-candidate tree: six networks of the v9h4 family (s2_g4k256_s600..605) retrained with the
# list-level augmentation (dc/s2_reaug.py, --cdrop 0.5, name + C) -> preds/s2_g4bC (raw mean, four sets).
# (First attempt inside aws2_g4aug2.sh failed: dc/s2_reaug.py had not been copied into this tree's dc/.)
set -e
cp /data/Deezer_Hack/data_challenge/dc/s2_*.py /data/t2/Deezer_Hack/data_challenge/dc/
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD OMP_NUM_THREADS=4
S="dev dev_uniform holdout test"
(python -m dc.s2_reaug cuda:0 0.5 C s2_g4k256_s600 s2_g4k256_s601 s2_g4k256_s602 2>&1 | grep --line-buffered -iE 'best valid|error|Traceback|No module') &
(python -m dc.s2_reaug cuda:1 0.5 C s2_g4k256_s603 s2_g4k256_s604 s2_g4k256_s605 2>&1 | grep --line-buffered -iE 'best valid|error|Traceback|No module') &
wait
python -m dc.s2_avg s2_g4bC $(for i in 600 601 602 603 604 605; do echo s2_g4k256_s${i}C; done) --sets $S > /dev/null
ls ../data/preds/s2_g4bC | tr '\n' ' '; echo
echo "G4BC DONE $(date -u +%H:%M:%S)"
