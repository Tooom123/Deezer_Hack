# S5: tb_v2 + learned-model scores on v8 rows (x_cknn_ens12_vote/item, s1_ens8), NaN on replayed queries
set -e
ls ../data/nn/x_cknn_ens12_vote ../data/nn/x_cknn_ens12_item ../data/nn/s1_ens8
[ -d ../data/runs/f23 ] || rsync -a relay:/vol/out/aws/runs/f23 ../data/runs/
S="dev dev_uniform holdout test"
python -m dc.s5_xfeat build dev dev_uniform holdout test rr_train
export LGB_THREADS=40 OMP_NUM_THREADS=40 S5_MINRANK=200 S5_LR=0.08 S5_MAXQ=40000
python -m dc.s5_xfeat train s5m3x 2>&1 | grep -E "train |own valid|title-only:|best it|gain|n0 in"
python -m dc.s5_xfeat run s5m3x tb_v3x $S
python -m dc.compose_run c23_tb_v2 f23 tb_v2 title_only --sets dev dev_uniform > /dev/null
python -m dc.compose_run c23_tb_v3x f23 tb_v3x title_only --sets dev dev_uniform > /dev/null
echo "== c23_tb_v3x vs c23_tb_v2"; python -m dc.harness score c23_tb_v3x --vs c23_tb_v2 | grep -E "title_only|ALL|bootstrap"
echo "S5X DONE"
