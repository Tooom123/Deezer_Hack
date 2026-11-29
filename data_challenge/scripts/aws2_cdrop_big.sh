# Machine 2 (GPUs), 1,000-candidate tree: with the list-level augmentation, does a larger network pay? (Without it
# S2 found that wider or deeper networks only overfitted.) Three networks d=256, 4 layers, 8 heads, --cdrop 0.5, with
# the seeds and recipes of s2_g4d_s800..802 (d=192, 3 layers, same augmentation), paired against them.
# Waits for the job g4bc to leave the GPUs.
set -e
until grep -q 'G4BC DONE' /data/logs/g4bc.log 2>/dev/null; do sleep 20; done
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD OMP_NUM_THREADS=4
S="dev dev_uniform"
B="--data k256_v9g4_g4a --emb --cross --layers 4 --d 256 --heads 8 --predict $S --cdrop 0.5"
run() { case $(($1 % 3)) in 0) R="--epochs 25 --patience 8";; 1) R="--drop 0.2 --epochs 40 --patience 10";; 2) R="--lr 1e-3 --epochs 25 --patience 8";; esac
  python -m dc.s2_train s2_g4w_s$1 --seed $1 $B --dev $2 $R | grep --line-buffered -E 'best valid|Error'; }
run 800 cuda:0 & run 801 cuda:1 & run 802 cuda:0 &
wait
python -m dc.s2_avg s2_g4w3 s2_g4w_s800 s2_g4w_s801 s2_g4w_s802 --sets $S > /dev/null
python -m dc.s2_avg s2_g4d3 s2_g4d_s800 s2_g4d_s801 s2_g4d_s802 --sets $S > /dev/null
for N in s2_g4w3 s2_g4d3; do
  python -m dc.ens r_$N --ver v8 --models $N:1 --sets $S > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v2 title_only --sets $S > /dev/null
done
echo "== 3 larger networks (d 256, 4 layers) vs the same 3 at d 192, 3 layers, both with candidate dropout 0.5"
python -m dc.harness score c_s2_g4w3 --vs c_s2_g4d3 | grep -E 'ALL|bootstrap'
echo "CDROP BIG DONE $(date -u +%H:%M:%S)"
