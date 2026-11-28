#!/usr/bin/env bash
# Modal wave 1 on features v2: XGBoost and CatBoost on GPU (L40S), in parallel; then download predictions.
export PATH="$HOME/.local/bin:$PATH"
cd /home/wass/track2/Deezer_Hack/data_challenge
M="uv run --with modal modal"
$M volume ls deezcovery-dc /feats/v2 | grep -c npy
$M run dc/modal_rank.py --name xgb_v2 --kind xgb > ../data/logs/modal_xgb_v2.log 2>&1 &
$M run dc/modal_rank.py --name cat_v2 --kind cat > ../data/logs/modal_cat_v2.log 2>&1 &
wait
tail -n 2 ../data/logs/modal_xgb_v2.log ../data/logs/modal_cat_v2.log
mkdir -p ../data/preds
for n in xgb_v2 cat_v2; do $M volume get --force deezcovery-dc /preds/$n ../data/preds/ ; done
ls -la ../data/preds/xgb_v2 ../data/preds/cat_v2
