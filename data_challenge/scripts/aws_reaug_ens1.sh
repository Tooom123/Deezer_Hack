# Machine 1: interim assembly of the augmented tree-1 networks, as soon as the 15 generation-3 networks are retrained
# (the generation-2 and generation-1 families follow in the same streams and are still the old ones here):
#   s2_ensC1 = rank average s2_g3BC x2 + s2_hA + s2_ycA + m_lgb_v9h3, compared with f22 on dev, sent to the hub.
set -e
S="dev dev_uniform holdout test"
G3=$(for i in 500 501 502 503 504 505 506 507 508 509 510 511; do echo s2_g3_s${i}C; done; for i in 500 501 502; do echo s2_g3s_s${i}C; done)
for N in $G3; do until [ -f ../data/preds/$N/test.npy ]; do sleep 15; done; done; sleep 10
python -m dc.s2_avg s2_g3BC $G3 --sets $S > /dev/null
python -m dc.s2_avg s2_ensC1 --rank s2_g3BC:2 s2_hA:1 s2_ycA:1 m_lgb_v9h3:1 --sets $S > /dev/null
t() { N=$1; shift; python -m dc.ens r_$N --ver v8 --models "$@" --sets $S > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v2 title_only --sets $S > /dev/null
  echo "== $N = $* vs f22"; python -m dc.harness score c_$N --vs f22 | grep -E 'ALL|bootstrap'; }
t z_c1 s2_ensC1:1
T=../data/s2/push_ensC1; rm -rf $T; mkdir -p $T
for X in $S; do cp ../data/preds/s2_ensC1/$X.npy $T/; cp ../data/feats/v8/$X.keys.npz $T/; done
ssh relay 'mkdir -p /vol/out/aws/s2/ens_m1C1'
for i in 1 2 3 4; do rsync -a $T/ relay:/vol/out/aws/s2/ens_m1C1/ && break; sleep 15; done
echo "REAUG1 M1 DONE $(date -u +%H:%M:%S)"
