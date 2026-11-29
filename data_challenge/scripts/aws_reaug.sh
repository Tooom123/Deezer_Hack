# Machine 1 (one stream on one GPU): the tree-1 networks of the f23 mix retrained with the list-level augmentation
# (dc/s2_reaug.py: same arguments and seed, --cdrop $P, name + C; rr_train only). Six such streams run side by side.
#   env GPU (cuda:0 / cuda:1), NETS ("name name ..."), P (default 0.5)
set -e
grep -q cdrop dc/s2_train.py || { echo 'CODE NOT SYNCED'; exit 1; }
python -m dc.s2_reaug $GPU ${P:-0.5} C $NETS 2>&1 | grep --line-buffered -E 'best valid|Error|Traceback'
echo "REAUG STREAM DONE $(date -u +%H:%M:%S)"
