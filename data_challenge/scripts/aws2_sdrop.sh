# Machine 2 (GPUs), 1,000-candidate tree: a second augmentation on top of the candidate dropout: hide visible tracks
# of the query (dc/s2_train.py --sdrop $P, the last visible track always stays) in the cosine and cross-attention
# inputs. Three networks with the seeds and recipes of s2_g4d_s800..802 (--cdrop 0.5 alone), paired against them.
#   env P (default 0.3), TAG (default s)
set -e
P=${P:-0.3}; TAG=${TAG:-s}
cp /data/Deezer_Hack/data_challenge/dc/s2_*.py /data/t2/Deezer_Hack/data_challenge/dc/
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD OMP_NUM_THREADS=4
S="dev dev_uniform"
B="--data k256_v9g4_g4a --emb --cross --layers 3 --d 192 --heads 6 --predict $S --cdrop 0.5 --sdrop $P"
run() { case $(($1 % 3)) in 0) R="--epochs 25 --patience 8";; 1) R="--drop 0.2 --epochs 40 --patience 10";; 2) R="--lr 1e-3 --epochs 25 --patience 8";; esac
  python -m dc.s2_train s2_g4${TAG}_s$1 --seed $1 $B --dev $2 $R | grep --line-buffered -E 'best valid|Error'; }
run 800 cuda:0 & run 801 cuda:1 & run 802 cuda:0 &
wait
python -m dc.s2_avg s2_g4${TAG}3 s2_g4${TAG}_s800 s2_g4${TAG}_s801 s2_g4${TAG}_s802 --sets $S > /dev/null
python -m dc.ens r_s2_g4${TAG}3 --ver v8 --models s2_g4${TAG}3:1 --sets $S > /dev/null
python -m dc.compose_run c_s2_g4${TAG}3 r_s2_g4${TAG}3 tb_v2 title_only --sets $S > /dev/null
echo "== 3 networks with candidate dropout 0.5 + visible-track dropout $P vs the same 3 with candidate dropout alone"
python -m dc.harness score c_s2_g4${TAG}3 --vs c_s2_g4d3 | grep -E 'ALL|bootstrap'
echo "SDROP DONE $(date -u +%H:%M:%S)"
