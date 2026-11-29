# S2 v3 variants on GPU 1 (valid on rr_train only, dev numbers for the best): dropout 0.2 / 40 epochs; lr 1e-3; batch 64
set -e
P="--emb --cross --layers 3 --d 192 --heads 6 --dev cuda:1 --predict dev dev_uniform holdout test"
python -m dc.s2_train s2_v3a $P --drop 0.2 --epochs 40 --patience 10 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_v3b $P --lr 1e-3 --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
python -m dc.s2_train s2_v3c $P --bs 64 --lr 3e-4 --epochs 25 --patience 8 | grep --line-buffered -E 'best valid|Error'
for M in s2_v3a s2_v3b s2_v3c; do
  python -m dc.ens rb_$M --ver v8 --models $M:1 m_lgb_v9p:1 --sets dev dev_uniform > /dev/null
  python -m dc.compose_run cb_$M rb_$M ref_v0 title_only --sets dev dev_uniform > /dev/null
  echo "== (b) $M + m_lgb_v9p vs m9p"; python -m dc.harness score cb_$M --vs m9p | grep -E 'ALL|bootstrap'
done
echo "S2V3 DONE"
