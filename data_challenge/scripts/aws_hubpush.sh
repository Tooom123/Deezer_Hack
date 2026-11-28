# Machine 1 -> hub (Modal volume, through the relay): what only this machine has (extra scorers, pair blocks, models,
# predictions, runs), so that machine 2 can work on the same tree.
cd /data/Deezer_Hack/data
rsync -a --inplace --exclude 'nn_nnp5t.pt' nn extra models preds runs relay:/vol/data/
ssh relay 'touch /vol/out/hubpush.done'
echo "HUBPUSH DONE $(date -u +%H:%M:%S)"
