# Machine 2 (GPU, light): the explorer's 8 contrastive encoders scored on the rows of the 1,000-candidate tree
# (/data/t2), then averaged like his x_cknn_ens8 (dc/cknn_avg.py). The base encoder is already scored there.
set -e
T1=/data/Deezer_Hack; T2=/data/t2/Deezer_Hack
cp -r $T1/data_challenge/explore $T2/data_challenge/; cp $T1/data_challenge/dc/cknn_avg.py $T2/data_challenge/dc/
cd $T2/data_challenge; export PYTHONPATH=$PWD DC_EXPLORE=$T2/data/explore
S="rr_train dev dev_uniform holdout test"
for TAG in _n10 _last _noid _s1 _s2 _s3 _s4; do
  [ -f $DC_EXPLORE/nn/x_cknn_item$TAG/test.npy ] && continue
  mkdir -p $DC_EXPLORE/cknn2$TAG
  rsync -a relay:/vol/explore/cknn2$TAG/model.pt $DC_EXPLORE/cknn2$TAG/model.pt
  G=$(nvidia-smi --query-gpu=index,memory.used --format=csv,noheader,nounits | sort -t, -k2 -n | head -1 | cut -d, -f1)
  unset CK_NEXT CK_LAST CK_NOID
  [ $TAG = _n10 ] && export CK_NEXT=10; [ $TAG = _last ] && export CK_LAST=1; [ $TAG = _noid ] && export CK_NOID=1
  CK_TAG=$TAG CUDA_VISIBLE_DEVICES=$G python -m explore.cknn2 score $S 2>&1 | tail -1
  echo "scored $TAG $(date -u +%H:%M:%S)"
done
python -m dc.cknn_avg x_cknn_ens8 - _n10 _last _noid _s1 _s2 _s3 _s4
echo "CKNN8 T2 DONE $(date -u +%H:%M:%S)"
