# S1: bench of s1_ens8 (average of 8 S1 scorers) added to nnp1, vs m9p and vs the 6-model tier
S="dev dev_uniform holdout test"
export V9_RAW=px LGB_THREADS=22 DC_PROCS=22
export NN_NAMES="nnp1 s1_ens8 ease_l3000 ease_l300" V9_DST=v9x_s1_ens8_a
python -m dc.feats9 rr_train $S
python -m dc.rerank m_s1_ens8_a --ver v9x_s1_ens8_a --objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000 --predict dev dev_uniform | grep -E 'train:|best iteration'
python -m dc.compose_run c_s1_ens8_a m_s1_ens8_a ref_v0 title_only --sets dev dev_uniform > /dev/null
echo "== c_s1_ens8_a ($NN_NAMES) vs m9p"
python -m dc.harness score c_s1_ens8_a --vs m9p | grep -E 'ALL|bootstrap|title|notitle'
echo "== c_s1_ens8_a vs c_s1_ens2_a (6 models)"
python -m dc.harness score c_s1_ens8_a --vs c_s1_ens2_a | grep -E 'bootstrap'
echo "BENCH s1_ens8 DONE"
