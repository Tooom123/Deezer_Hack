# S5: title-only re-ranker v2 (wider candidates: PRF playlist vote, artists of the title; all scen-4 replays)
set -e
export DC_PROCS=${DC_PROCS:-24} LGB_THREADS=${LGB_THREADS:-24}
S="dev dev_uniform holdout test"
python -m dc.s5_title2 feats dev dev_uniform
python -m dc.s5_title2 feats rr_train holdout test
python -m dc.s5_title2 train s5m2
python -m dc.s5_title2 run s5m2 tb_v2 $S
python -m dc.compose_run s5c2 f20 tb_v2 title_only --sets $S > /dev/null
echo "== s5c2 vs s5c1 (tb_v1)"; python -m dc.harness score s5c2 --vs s5c1
echo "S5V2 DONE"
