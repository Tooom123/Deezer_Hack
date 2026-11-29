export GPU=cuda:0 NETS="s2_g3_s501 s2_g3_s504 s2_g3_s507 s2_g3_s510"
# S2 final refit (rr_train + dev + dev_uniform) of the nets in $NETS on $GPU
set -e
grep -q extra_train dc/s2_train.py || { echo 'CODE NOT SYNCED'; exit 1; }
python -m dc.s2_retrain $GPU $NETS 2>&1 | grep --line-buffered -E 'best valid|training queries from|Error|Traceback|^--'
echo "S2R DONE $NETS"
