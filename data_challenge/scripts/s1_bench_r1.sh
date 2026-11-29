# S1 bench of s1_r1, queued: waits for its scores and for the previous S1 bench to leave the CPU
N=s1_r1
while [ ! -f ../data/nn/$N/test.npy ] || pgrep -f "jobs/s1_score_hybt\." > /dev/null || pgrep -f "jobs/s1_r1\." > /dev/null; do sleep 20; done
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
bench $N "$N ease_l3000 ease_l300"
bench ${N}_a "nnp1 $N ease_l3000 ease_l300"
echo "BENCH $N DONE"
