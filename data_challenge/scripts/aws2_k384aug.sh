# Machine 2 (GPUs), 1,000-candidate tree: longer lists with the candidate dropout. S2's top-384 networks
# (s2_g4a384_s800..805) brought nothing without augmentation; with --cdrop 0.5 a training list of 384 shows about
# 192 candidates, so the extra rows may now pay. Networks $SEEDS retrained with s2_reaug (name + C), four sets;
# with EVAL=1 the first three are compared with the top-256 augmented networks of the same seeds (c_s2_g4d3).
set -e
SEEDS=${SEEDS:-"800 801 802"}
cp /data/Deezer_Hack/data_challenge/dc/s2_*.py /data/t2/Deezer_Hack/data_challenge/dc/
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD OMP_NUM_THREADS=4
S="dev dev_uniform"
i=0
for SD in $SEEDS; do
  (python -m dc.s2_reaug cuda:$((i % 2)) 0.5 C s2_g4a384_s$SD 2>&1 | grep --line-buffered -iE 'best valid|error|Traceback|No module') &
  i=$((i + 1))
done
wait
if [ "${EVAL:-1}" = 1 ]; then
  python -m dc.s2_avg s2_g4x3 s2_g4a384_s800C s2_g4a384_s801C s2_g4a384_s802C --sets $S > /dev/null
  python -m dc.ens r_s2_g4x3 --ver v8 --models s2_g4x3:1 --sets $S > /dev/null
  python -m dc.compose_run c_s2_g4x3 r_s2_g4x3 tb_v2 title_only --sets $S > /dev/null
  echo "== 3 augmented networks on the top 384 vs the same 3 seeds on the top 256 (both --cdrop 0.5)"
  python -m dc.harness score c_s2_g4x3 --vs c_s2_g4d3 | grep -E 'ALL|bootstrap'
fi
echo "K384AUG DONE $(date -u +%H:%M:%S)"
