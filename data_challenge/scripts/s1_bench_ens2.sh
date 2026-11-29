# S1: bench of s1_ens2 (average of 6 S1 scorers) added to nnp1, vs m9p
S="dev dev_uniform holdout test"
export V9_RAW=px LGB_THREADS=22 DC_PROCS=22
bench() {  # $1 version suffix, $2 NN_NAMES
  export NN_NAMES="$2" V9_DST=v9x_$1
  python -m dc.feats9 rr_train $S
  python -m dc.rerank m_$1 --ver v9x_$1 --objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000 --predict dev dev_uniform | grep -E 'train:|best iteration'
  python -m dc.compose_run c_$1 m_$1 ref_v0 title_only --sets dev dev_uniform > /dev/null
  echo "== c_$1 ($2) vs m9p"
  python -m dc.harness score c_$1 --vs m9p | grep -E 'ALL|bootstrap|title|notitle'
}
bench s1_ens2_a "nnp1 s1_ens2 ease_l3000 ease_l300"
echo "BENCH s1_ens2 DONE"
