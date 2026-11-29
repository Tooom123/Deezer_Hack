# Machine 2 (GPUs), 1,000-candidate tree: the generation-4 family of f23 (s2_g4a_s800..805) retrained with the
# list-level augmentation (--cdrop $P, rr_train only) as s2_g4${TAG}_s800..805. Seeds 800-802 already exist from the
# paired test (scripts/aws2_cdrop.sh, dev and dev_uniform only): they are only predicted on holdout and test here.
#   env P (default 0.5), TAG (default d)   ->  preds/s2_g4${TAG}A (raw mean of the six networks, four sets)
set -e
P=${P:-0.5}; TAG=${TAG:-d}
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD OMP_NUM_THREADS=4
S="dev dev_uniform holdout test"
B="--data k256_v9g4_g4a --emb --cross --layers 3 --d 192 --heads 6 --cdrop $P"
rec() { case $(($1 % 3)) in 0) R="--epochs 25 --patience 8";; 1) R="--drop 0.2 --epochs 40 --patience 10";; 2) R="--lr 1e-3 --epochs 25 --patience 8";; esac; }
run() { rec $1; python -m dc.s2_train s2_g4${TAG}_s$1 --seed $1 $B --predict $S --dev $2 $R | grep --line-buffered -E 'best valid|Error'; }
run 803 cuda:1 & run 804 cuda:0 & run 805 cuda:1 &
wait
for SD in 800 801 802; do
  until [ -f ../data/models/s2_g4${TAG}_s$SD.json ]; do sleep 20; done
  rec $SD; python -m dc.s2_train s2_g4${TAG}_s$SD --seed $SD $B --dev cuda:0 $R --predict-only --predict holdout test | grep -E 'Error' || true
done
python -m dc.s2_avg s2_g4${TAG}A $(for i in 800 801 802 803 804 805; do echo s2_g4${TAG}_s$i; done) --sets $S > /dev/null
ls ../data/preds/s2_g4${TAG}A | tr '\n' ' '; echo
echo "G4AUG DONE $(date -u +%H:%M:%S)"
