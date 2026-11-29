# Machine 1 (GPU $G): the rest of S2's generation-3 fleet with the relevance-feedback scores as inputs
# (tensors k256_v9h3_g3r built by scripts/s2_g3r.sh; seeds 500-502 exist). Same recipes by seed as scripts/s2_g3.sh.
# The job with EVAL=1 waits for the other one, averages the 12 networks (s2_g3rA) and tests them in f22's mix.
set -e
G=${G:-0}; SEEDS=${SEEDS:-503 504 505 506 507}
S="dev dev_uniform holdout test"
B="--data k256_v9h3_g3r --emb --cross --layers 3 --d 192 --heads 6 --dev cuda:$G --predict $S"
for SD in $SEEDS; do
  case $((SD % 3)) in
    0) R="--epochs 25 --patience 8";;
    1) R="--drop 0.2 --epochs 40 --patience 10";;
    2) R="--lr 1e-3 --epochs 25 --patience 8";;
  esac
  python -m dc.s2_train s2_g3r_s$SD --seed $SD $B $R | grep --line-buffered -E 'best valid|Error'
done
echo "G3R FLEET G$G DONE $(date -u +%H:%M:%S)"
[ "${EVAL:-0}" = 1 ] || exit 0
until grep -q 'G3R FLEET G1 DONE' /data/logs/g3r1.log 2>/dev/null; do sleep 20; done
python -m dc.s2_avg s2_g3rA $(for i in 500 501 502 503 504 505 506 507 508 509 510 511; do echo s2_g3r_s$i; done) > /dev/null
t() { N=$1; shift; python -m dc.ens r_$N --ver v8 --models "$@" --sets $S > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v2 title_only --sets $S > /dev/null
  echo "== $N = $* vs f22"; python -m dc.harness score c_$N --vs f22 | grep -E 'ALL|bootstrap'; }
t w_r1 s2_g3B:2 s2_g3rA:1 s2_hA:1 s2_ycA:1 m_lgb_v9h3:1
t w_r2 s2_g3B:2 s2_g3rA:2 s2_hA:1 s2_ycA:1 m_lgb_v9h3:1
t w_r3 s2_g3B:1 s2_g3rA:2 s2_hA:1 s2_ycA:1 m_lgb_v9h3:1
echo "G3R EVAL DONE $(date -u +%H:%M:%S)"
