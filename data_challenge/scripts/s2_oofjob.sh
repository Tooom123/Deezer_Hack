# S2 as a feature of the tree second pass: 5 fold nets (v2b recipe; folds = query index mod 5, as p1/lr), merged into
# nn/s2nn (out of fold on rr_train), then LightGBM v9s + s2nn (22 threads) against m_lgb_v9s on dev.
set -e
S="dev dev_uniform holdout test"
P="--emb --cross --layers 3 --d 192 --heads 6 --epochs 25 --patience 8 --dev cuda:0 --predict $S"
for F in 0 1 2 3 4; do python -m dc.s2_train s2_oof_f$F --fold $F --seed $((40 + F)) $P | grep --line-buffered -E 'best valid|Error'; done
python -m dc.s2_oof s2_oof s2nn
export NN_NAMES="nnp1 ease_l3000 ease_l300 s2nn" V9_RAW="px st" V9_DST=v9x_s2nn LGB_THREADS=22
python -m dc.feats9 rr_train $S
python -m dc.rerank m_lgb_v9x_s2nn --ver v9x_s2nn --objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000 --predict $S | grep --line-buffered -E 'train:|best iteration|gain'
python -m dc.compose_run c_v9x_s2nn m_lgb_v9x_s2nn ref_v0 title_only --sets dev dev_uniform > /dev/null
python -m dc.ens r_v9s_only2 --ver v8 --models m_lgb_v9s:1 --sets dev dev_uniform > /dev/null
python -m dc.compose_run c_v9s_only2 r_v9s_only2 ref_v0 title_only --sets dev dev_uniform > /dev/null
echo "== v9s + s2nn feature vs m_lgb_v9s"; python -m dc.harness score c_v9x_s2nn --vs c_v9s_only2 | grep -E 'ALL|bootstrap|title|notitle'
echo "== v9s + s2nn feature vs m9p"; python -m dc.harness score c_v9x_s2nn --vs m9p | grep -E 'ALL|bootstrap'
echo "S2OOF DONE"
