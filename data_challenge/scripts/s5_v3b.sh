# S5: v3 features, rows filtered to min source rank < 250 (label-free), faster training
set -e
export LGB_THREADS=${LGB_THREADS:-12} S5_MINRANK=250 S5_LR=0.08
S="dev dev_uniform holdout test"
python -m dc.s5_title3 train s5m3b
python -m dc.s5_title3 run s5m3b tb_v3b $S
python -m dc.compose_run s5c3b f20 tb_v3b title_only --sets $S > /dev/null
echo "== s5c3b vs s5c1 (tb_v1)"; python -m dc.harness score s5c3b --vs s5c1
echo "S5V3B DONE"
