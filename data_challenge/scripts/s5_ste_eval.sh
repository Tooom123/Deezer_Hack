# S5: compare title encoders for the embedding-title vote (GPU 0, < 4 GB)
export HF_HOME=/data/hf CUDA_VISIBLE_DEVICES=0 OMP_NUM_THREADS=4
for M in intfloat/multilingual-e5-large intfloat/multilingual-e5-base; do
  STE_MODEL=$M python -m dc.s5_ste_eval || echo "FAILED $M"
done
echo "S5STE DONE"
