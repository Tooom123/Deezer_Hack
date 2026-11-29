# S2: prepare the top-256 tensors (GPU 1 for the transform), then a first small listwise model (features only,
# self-attention, 20,000 training queries) on GPU 0, and its dev numbers.
set -e
S="dev dev_uniform holdout test"
until [ -f ../data/p1/lr/test.npy ] && grep -q 'OOF LR DONE' /data/logs/oof.log; do sleep 15; done
ls -la ../data/p1/lr/
S2_K=256 S2_DEV=cuda:1 python -m dc.s2_prep rr_train $S
python -m dc.s2_train s2_v0 --n-train 20000 --layers 2 --d 128 --heads 4 --epochs 12 --dev cuda:0 --predict $S
bash scripts/s2_eval.sh s2_v0
echo "S2V0 DONE"
