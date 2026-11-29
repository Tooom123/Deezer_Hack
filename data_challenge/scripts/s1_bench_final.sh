# S1 final: average of every finished S1 scorer into s1_ensf, pushed, then bench added to nnp1 vs m9p
M="s1_r1 s1_r2 s1_r3"
for d in ../data/nn/s1_r5 ../data/nn/s1_r6 ../data/nn/s1_f0_* ../data/nn/s1_g1_*; do [ -f $d/test.npy ] && M="$M $(basename $d)"; done
echo "members: $M"
python -m dc.s1_avg s1_ensf $M
rsync -a ../data/nn/s1_ensf relay:/vol/out/aws/nn/ && echo "scores pushed: s1_ensf"
S="dev dev_uniform holdout test"
export V9_RAW=px LGB_THREADS=22 DC_PROCS=22
export NN_NAMES="nnp1 s1_ensf ease_l3000 ease_l300" V9_DST=v9x_s1_ensf_a
python -m dc.feats9 rr_train $S
python -m dc.rerank m_s1_ensf_a --ver v9x_s1_ensf_a --objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000 --predict dev dev_uniform | grep -E 'train:|best iteration'
python -m dc.compose_run c_s1_ensf_a m_s1_ensf_a ref_v0 title_only --sets dev dev_uniform > /dev/null
echo "== c_s1_ensf_a ($NN_NAMES) vs m9p"
python -m dc.harness score c_s1_ensf_a --vs m9p | grep -E 'ALL|bootstrap|title|notitle'
echo "== c_s1_ensf_a vs c_s1_ens_a (4 models)"
python -m dc.harness score c_s1_ensf_a --vs c_s1_ens_a | grep -E 'bootstrap'
echo "BENCH s1_ensf DONE"
