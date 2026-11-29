# S5: v3 features / tb_v2 settings with other ranking objectives (xendcg, binary)
set -e
export LGB_THREADS=24 OMP_NUM_THREADS=24 S5_MINRANK=200 S5_LR=0.08 S5_MAXQ=40000
S="dev dev_uniform holdout test"
for O in rank_xendcg binary; do
  S5_OBJ=$O python -m dc.s5_title3 train s5m3c_$O 2>&1 | grep -E "own valid|title-only:|best it"
  python -m dc.s5_title3 run s5m3c_$O tb_o_$O $S > /dev/null
  python -m dc.compose_run c_tb_o_$O f20 tb_o_$O title_only --sets $S > /dev/null
  echo "== c_tb_o_$O vs s5c3c (tb_v2)"; python -m dc.harness score c_tb_o_$O --vs s5c3c | grep -E "title_only|bootstrap"
done
echo "S5OBJ DONE"
