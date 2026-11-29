# FINAL REFIT, machine 1 — NOT TO BE LAUNCHED WITHOUT THE USER'S EXPLICIT AGREEMENT (see « Décisions en attente »
# in submissions/LOG.md: it trains on dev and dev_uniform, which then stop being selection sets).
# Refits a list of finished S2 networks with their own arguments and seed on rr_train + dev + dev_uniform
# (dc/s2_retrain.py; early stopping still on the last 3,000 rr_train queries), as <name>R, holdout and test only.
#   env GPU (cuda:0 / cuda:1), NETS ("name name ...")
set -e
grep -q extra_train dc/s2_train.py || { echo 'CODE NOT SYNCED'; exit 1; }
python -m dc.s2_retrain $GPU $NETS 2>&1 | grep --line-buffered -E 'best valid|training queries from|Error|Traceback'
echo "REFIT STREAM DONE $(date -u +%H:%M:%S)"
