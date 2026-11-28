# GPU machine (CPU): features v9a = v8 + neural scorer nnp1 (pulled from Modal) + EASE (lambda 3000 and 300),
# LightGBM on the 100,000-query rr_train, compared with m8b (same settings on v8) inside this tree.
set -e
mkdir -p ../data/nn
rsync -a relay:/vol/data/nn/nnp1 ../data/nn/
ls -la ../data/nn/nnp1
export NN_NAMES="nnp1 ease_l3000 ease_l300" V9_DST=v9a
python -m dc.feats9 rr_train dev dev_uniform holdout test
S="dev dev_uniform holdout test"
python -m dc.rerank m_lgb_v9a --ver v9a --objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000 --predict $S
python -m dc.compose_run m9a m_lgb_v9a ref_v0 title_only --sets $S
python -m dc.harness score m9a --vs m8b
