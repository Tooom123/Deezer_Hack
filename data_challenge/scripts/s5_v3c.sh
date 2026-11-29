# S5: v3 features, rows with min source rank < 200, 40k training queries (all genuine title-only kept), 24 threads
set -e
export LGB_THREADS=24 OMP_NUM_THREADS=24 S5_MINRANK=200 S5_LR=0.08 S5_MAXQ=40000
S="dev dev_uniform holdout test"
python -m dc.s5_title3 train s5m3c
python -m dc.s5_title3 run s5m3c tb_v3c $S
python -m dc.compose_run s5c3c f20 tb_v3c title_only --sets $S > /dev/null
echo "== s5c3c vs s5c1 (tb_v1)"; python -m dc.harness score s5c3c --vs s5c1
echo "S5V3C DONE"
