# Machine 2: the explorer's contrastive playlist neighbourhood (explore/cknn2.py, his trained model from the hub)
# scored on the rows of the 1,000-candidate tree (/data/t2), on the GPU with the most free memory.
set -e
T1=/data/Deezer_Hack; T2=/data/t2/Deezer_Hack
cp -r $T1/data_challenge/explore $T2/data_challenge/
cd $T2/data_challenge; export PYTHONPATH=$PWD DC_EXPLORE=$T2/data/explore
mkdir -p $DC_EXPLORE/cknn2 ../data/nn
rsync -a relay:/vol/explore/cknn2/model.pt $DC_EXPLORE/cknn2/model.pt
G=$(nvidia-smi --query-gpu=index,memory.used --format=csv,noheader,nounits | sort -t, -k2 -n | head -1 | cut -d, -f1)
echo "gpu $G"; nvidia-smi --query-gpu=index,memory.used --format=csv,noheader
CUDA_VISIBLE_DEVICES=$G python -m explore.cknn2 score rr_train dev dev_uniform holdout test
cp -r $DC_EXPLORE/nn/x_cknn_vote $DC_EXPLORE/nn/x_cknn_item ../data/nn/
ls -la ../data/nn/x_cknn_vote/
echo "CKNN T2 DONE $(date -u +%H:%M:%S)"
