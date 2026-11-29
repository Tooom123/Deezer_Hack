# S5: title-only learned re-ranker, features -> train -> run tb_v1 -> composed with f20 and scored on dev
set -e
export DC_PROCS=${DC_PROCS:-12} LGB_THREADS=${LGB_THREADS:-12}
S="dev dev_uniform holdout test"
python -m dc.s5_title feats dev dev_uniform
python -m dc.s5_title feats rr_train holdout test
python -m dc.s5_title train s5m1
python -m dc.s5_title run s5m1 tb_v1 $S
python -m dc.compose_run s5c1 f20 tb_v1 title_only --sets $S > /dev/null
python -m dc.harness score s5c1 --vs f20
echo "S5V1 DONE"
