# Machine 1 (CPU): first-stage scores for a second pass with list-context features (explorer's lever).
# Out-of-fold scores of the 100,000 rr_train queries with the best feature set (v9p), 5 folds, lambdarank then binary
# (probabilities); the other sets keep the full models' scores (m_lgb_v9p, m_lgb_v9p_bin). Everything is gathered as
# data/p1/<lr|bin>/<set>.npy (rows of v8) and sent to the hub (/vol/out/aws/p1).
set -e
export NN_NAMES="nnp1 ease_l3000 ease_l300" V9_RAW=px LGB_THREADS=44
python -m dc.rerank oof_v9p_lr --ver v9p --objective lambdarank --oof 5 --oof-rounds 500
mkdir -p ../data/p1/lr ../data/p1/bin
cp ../data/preds/oof_v9p_lr/rr_train.npy ../data/p1/lr/
for S in dev dev_uniform holdout test; do cp ../data/preds/m_lgb_v9p/$S.npy ../data/p1/lr/; cp ../data/preds/m_lgb_v9p_bin/$S.npy ../data/p1/bin/; done
ssh relay 'mkdir -p /vol/out/aws/p1'
rsync -a ../data/p1/lr relay:/vol/out/aws/p1/
echo "OOF LR DONE $(date -u +%H:%M:%S)"
R=$(python -c "import json; print(json.load(open('../data/models/m_lgb_v9p_bin.json'))['best_iteration'])")
python -m dc.rerank oof_v9p_bin --ver v9p --objective binary --oof 5 --oof-rounds $R
cp ../data/preds/oof_v9p_bin/rr_train.npy ../data/p1/bin/
rsync -a ../data/p1/bin relay:/vol/out/aws/p1/
echo "OOF BIN DONE $(date -u +%H:%M:%S)"
