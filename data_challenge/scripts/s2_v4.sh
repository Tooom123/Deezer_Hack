# S2 v4: v2b recipe + frozen nnp4 (= nnp1 recipe, saved) item embeddings (candidates, visible tracks, cosines)
set -e
ls -la ../data/models/nn_nnp*.pt
python -m dc.s2_train s2_v4 --nnp nnp4 --emb --cross --layers 3 --d 192 --heads 6 --epochs 25 --patience 8 --dev cuda:1 --predict dev dev_uniform holdout test
bash scripts/s2_eval.sh s2_v4
echo "S2V4 DONE"
