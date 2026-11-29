# S5: v4 features (v3 + ste K10/K100 variants, PRF seeded by the embedding vote, artist mass in the embedding vote)
set -e
export DC_PROCS=20 HF_HOME=/data/hf CUDA_VISIBLE_DEVICES=1
python -m dc.s5_title4 feats dev dev_uniform rr_train holdout test
echo "S5V4F DONE"
