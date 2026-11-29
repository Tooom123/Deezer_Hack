# S5: v5 features (v4 + exact-title shares weighted by 1/length and 1/min(length, 50)), v3c settings, seed 1
set -e
export DC_PROCS=20 HF_HOME=/data/hf CUDA_VISIBLE_DEVICES=1
S="dev dev_uniform holdout test"
python -m dc.s5_title5 feats dev dev_uniform rr_train holdout test
export LGB_THREADS=24 OMP_NUM_THREADS=24 S5_MINRANK=200 S5_LR=0.08 S5_MAXQ=40000
python -m dc.s5_title5 train s5m5_1 2>&1 | grep -E "own valid|title-only:|best it|n0 in|gain"
python -m dc.s5_title5 run s5m5_1 tb_v5a $S
python -m dc.compose_run c_tb_v5a f20 tb_v5a title_only --sets $S > /dev/null
echo "== c_tb_v5a vs s5c3c (tb_v2)"; python -m dc.harness score c_tb_v5a --vs s5c3c | grep -E "title_only|ALL|bootstrap"
echo "S5V5 DONE"
