# S5 secondary: recall ceiling of v8 candidates ∪ title candidates on dev « titre + 1 »
set -e
export DC_PROCS=8 HF_HOME=/data/hf CUDA_VISIBLE_DEVICES=1 S5_SCEN=1 S5_FDIR=feats3_t1
python -m dc.s5_title3 feats dev
python -m dc.s5_t1ceil
echo "S5T1 DONE"
