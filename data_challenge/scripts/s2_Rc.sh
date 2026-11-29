export GPU=cuda:1 NETS="s2_g3_s502 s2_g3_s505 s2_g3_s508 s2_g3_s511"
# S2 final refit (rr_train + dev + dev_uniform) of the nets in $NETS on $GPU
set -e
grep -q extra_train dc/s2_train.py || { echo 'CODE NOT SYNCED'; exit 1; }
python -m dc.s2_retrain $GPU $NETS 2>&1 | grep --line-buffered -E 'best valid|training queries from|Error|Traceback|^--'
echo "S2R DONE $NETS"
