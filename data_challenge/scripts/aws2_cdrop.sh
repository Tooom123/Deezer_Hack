# Machine 2 (GPUs), 1,000-candidate tree: list-level augmentation for the S2 networks (dc/s2_train.py --cdrop: each
# candidate of a training list is hidden with probability P, out of the attention and of the loss). The networks are
# data-limited (halving the queries costs 0.0013), so an augmentation may stand in for more queries.
# Three networks with the seeds and recipes of s2_g4a_s800..802, paired against them on dev and dev_uniform.
#   env P (default 0.25), TAG (default c)
set -e
P=${P:-0.25}; TAG=${TAG:-c}
cp /data/Deezer_Hack/data_challenge/dc/s2_*.py /data/t2/Deezer_Hack/data_challenge/dc/
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD OMP_NUM_THREADS=4
S="dev dev_uniform"
B="--data k256_v9g4_g4a --emb --cross --layers 3 --d 192 --heads 6 --predict $S --cdrop $P"
run() { case $(($1 % 3)) in 0) R="--epochs 25 --patience 8";; 1) R="--drop 0.2 --epochs 40 --patience 10";; 2) R="--lr 1e-3 --epochs 25 --patience 8";; esac
  python -m dc.s2_train s2_g4${TAG}_s$1 --seed $1 $B --dev $2 $R | grep --line-buffered -E 'best valid|Error'; }
run 800 cuda:0 & run 801 cuda:1 & run 802 cuda:0 &
wait
grep -hE 's2_g4a_s80[012]\] best valid' /data/logs/s2_g4a.log | cut -c1-90
python -m dc.s2_avg s2_g4${TAG}3 s2_g4${TAG}_s800 s2_g4${TAG}_s801 s2_g4${TAG}_s802 --sets $S > /dev/null
[ -f ../data/preds/s2_g4aref3/dev.npy ] || python -m dc.s2_avg s2_g4aref3 s2_g4a_s800 s2_g4a_s801 s2_g4a_s802 --sets $S > /dev/null
for N in s2_g4${TAG}3 s2_g4aref3; do
  [ -f ../data/runs/c_$N/dev.parquet ] && [ $N = s2_g4aref3 ] && continue
  python -m dc.ens r_$N --ver v8 --models $N:1 --sets $S > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v2 title_only --sets $S > /dev/null
done
echo "== 3 networks with candidate dropout $P vs the same 3 without"; python -m dc.harness score c_s2_g4${TAG}3 --vs c_s2_g4aref3 | grep -E 'ALL|bootstrap'
echo "CDROP DONE $(date -u +%H:%M:%S)"
