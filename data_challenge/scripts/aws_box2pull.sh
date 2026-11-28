# Machine 2: pull the pipeline tree from the hub (Modal volume, through the relay). Static parts first (in parallel),
# then what machine 1 pushes (extra scorers, pair blocks, models, predictions, runs), retried until its marker is there.
mkdir -p /data/Deezer_Hack/data/feats/v8 /data/Deezer_Hack/data_challenge
cd /data/Deezer_Hack
for P in base cache val meta cands; do
  rsync -a --inplace --exclude 'ease_*' --exclude 'nnp*' relay:/vol/data/$P /data/Deezer_Hack/data/ &
done
for F in rr_train.X.npy rr_train.keys.npz dev dev_uniform holdout test; do
  rsync -a --inplace --include="$F*" --exclude='*' relay:/vol/data/feats/v8/ /data/Deezer_Hack/data/feats/v8/ &
done
wait
echo "STATIC DONE $(date -u +%H:%M:%S)"; du -sh /data/Deezer_Hack/data
for i in $(seq 1 40); do
  rsync -a --inplace --exclude 'nn_nnp5t.pt' relay:/vol/data/nn relay:/vol/data/extra relay:/vol/data/models relay:/vol/data/preds relay:/vol/data/runs /data/Deezer_Hack/data/
  ssh relay 'test -f /vol/out/hubpush.done' && break
  sleep 20
done
rsync -a --inplace --exclude 'nn_nnp5t.pt' relay:/vol/data/nn relay:/vol/data/extra relay:/vol/data/models relay:/vol/data/preds relay:/vol/data/runs /data/Deezer_Hack/data/
du -sh /data/Deezer_Hack/data; ls /data/Deezer_Hack/data/nn /data/Deezer_Hack/data/extra
tail -1 /data/pip.log
echo "PULL DONE $(date -u +%H:%M:%S)"
