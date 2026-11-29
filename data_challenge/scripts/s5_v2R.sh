# S5: tb_v2R = tb_v2 settings (s5m3c) refit with the genuine title-only queries of dev and dev_uniform added;
# predicted on holdout and test only (dev numbers of this model are in-sample).
set -e
export LGB_THREADS=24 OMP_NUM_THREADS=24 S5_MINRANK=200 S5_LR=0.08 S5_MAXQ=40000 S5_EXTRA="dev dev_uniform"
python -m dc.s5_title3 train s5m3cR 2>&1 | grep -E "train |\+ |own valid|best it"
python -m dc.s5_title3 run s5m3cR tb_v2R holdout test
rsync -a ../data/runs/tb_v2R relay:/vol/out/aws/runs/ && echo "pushed tb_v2R" || echo "relay unavailable"
echo "S5V2R DONE"
