# S5: title-only re-ranker v3 = v2 + sentence-embedding neighbour titles (dc/s5_ste.py, e5-base on one GPU)
set -e
export DC_PROCS=${DC_PROCS:-24} LGB_THREADS=${LGB_THREADS:-24} HF_HOME=/data/hf CUDA_VISIBLE_DEVICES=${S5_GPU:-1}
S="dev dev_uniform holdout test"
python -m dc.s5_title3 feats dev dev_uniform rr_train holdout test
python -m dc.s5_title3 train s5m3
python -m dc.s5_title3 run s5m3 tb_v3 $S
python -m dc.compose_run s5c3 f20 tb_v3 title_only --sets $S > /dev/null
echo "== s5c3 vs s5c1 (tb_v1)"; python -m dc.harness score s5c3 --vs s5c1
echo "S5V3 DONE"
