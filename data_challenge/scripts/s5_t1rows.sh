# S5: title-model score on the v8 rows of « titre + 1 » queries -> data/nn/s5_t1/<set>.npy (NaN elsewhere).
# The model is trained without any scenario-1 query (S5_EXCL_SCEN=1), so rr_train scores are out of sample.
set -e
export DC_PROCS=20 HF_HOME=/data/hf CUDA_VISIBLE_DEVICES=1
S5_ONLYSCEN=1 S5_FDIR=feats4_t1 python -m dc.s5_title4 feats rr_train dev dev_uniform holdout test
LGB_THREADS=24 OMP_NUM_THREADS=24 S5_MINRANK=200 S5_LR=0.08 S5_MAXQ=40000 S5_EXCL_SCEN=1 \
  python -m dc.s5_title4 train s5m4_x1 2>&1 | grep -E "train |own valid|title-only:|best it"
S5_FDIR=feats4_t1 python -m dc.s5_title4 rows s5m4_x1 s5_t1 rr_train dev dev_uniform holdout test
rsync -a ../data/nn/s5_t1 relay:/vol/out/aws/nn/ && echo "pushed nn/s5_t1" || echo "relay unavailable"
echo "S5T1ROWS DONE"
