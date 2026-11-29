# S1: score the five sets from the best saved state of s1_hybt (GPU 0), then the re-ranker bench
export CUDA_VISIBLE_DEVICES=0 NN_NAME=s1_hybt NN_TITLE=1 NN_HYB=1 NN_MINUTES=30 NN_LOAD=1
python -m dc.s1_prefix 2>&1 | grep --line-buffered -v Warning
echo "s1_hybt scored"
bash scripts/s1_bench_hybt.sh
