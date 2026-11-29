# S2: re-write predictions of the nets that may have read the top-256 tensors while s2_w (old code) rewrote them
set -e
python -m dc.s2_repred cuda:0 s2_oof_f0 s2_oof_f1 s2_v3a_s11 s2_v3a_s12 s2_v3a_s13 s2_v4_s21 s2_v4_s22 s2_v3b_s31 2>&1 | grep --line-buffered -E 'holdout|Error|Traceback'
echo "S2RP1 DONE"
