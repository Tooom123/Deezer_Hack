# S5: v3 features, larger training: rows with min source rank < 400, all queries, 127 leaves, 24 threads
set -e
export LGB_THREADS=24 OMP_NUM_THREADS=24 S5_MINRANK=400 S5_LR=0.08 S5_LEAVES=127
S="dev dev_uniform holdout test"
python -m dc.s5_title3 train s5m3d
python -m dc.s5_title3 run s5m3d tb_v3d $S
python -m dc.compose_run s5c3d f20 tb_v3d title_only --sets $S > /dev/null
echo "== s5c3d vs s5c3c (tb_v2)"; python -m dc.harness score s5c3d --vs s5c3c
echo "S5V3D DONE"
