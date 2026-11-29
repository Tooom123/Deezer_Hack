# S5: v4 features, v3c settings, 3 seeds; single model and seed average vs tb_v2 (s5c3c)
set -e
export LGB_THREADS=24 OMP_NUM_THREADS=24 S5_MINRANK=200 S5_LR=0.08 S5_MAXQ=40000
S="dev dev_uniform holdout test"
for SD in 1 2 3; do S5_SEED=$SD python -m dc.s5_title4 train s5m4_$SD 2>&1 | grep -E "own valid|title-only:|best it|n0 in"; done
python -m dc.s5_title4 run s5m4_1 tb_v4a $S
python -m dc.s5_title4 run s5m4_1,s5m4_2,s5m4_3 tb_v4s $S
for R in tb_v4a tb_v4s; do
  python -m dc.compose_run c_$R f20 $R title_only --sets $S > /dev/null
  echo "== c_$R vs s5c3c (tb_v2)"; python -m dc.harness score c_$R --vs s5c3c | grep -E "title_only|ALL|bootstrap"
done
echo "S5V4 DONE"
