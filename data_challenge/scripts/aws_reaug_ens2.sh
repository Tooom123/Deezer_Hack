# Machine 1: a fourth augmented family for the tree-1 ensemble: the 12 generation-3 networks with relevance-feedback
# inputs (s2_g3r_s500..511) retrained with candidate dropout (jobs rb0..rb5, scripts/aws_reaug.sh). Waits for them,
# then compares on dev the tree-1 ensemble with and without this family (title-only tb_v2), and sends the wider
# ensemble with the row keys to the hub (ens_m1C2) for the final mix on machine 2.
set -e
for i in 0 1 2 3 4 5; do until grep -q 'REAUG STREAM DONE' /data/logs/rb$i.log 2>/dev/null; do sleep 20; done; done
S="dev dev_uniform holdout test"
python -m dc.s2_avg s2_g3rC $(for i in 500 501 502 503 504 505 506 507 508 509 510 511; do echo s2_g3r_s${i}C; done) --sets $S > /dev/null
python -m dc.s2_avg s2_ensC2 --rank s2_g3BC:2 s2_g3rC:1 s2_hAC:1 s2_ycAC:1 m_lgb_v9h3:1 --sets $S > /dev/null
python -m dc.s2_avg s2_ensC3 --rank s2_g3BC:1 s2_g3rC:1 s2_hAC:1 s2_ycAC:1 m_lgb_v9h3:1 --sets $S > /dev/null
for N in s2_ensC s2_ensC2 s2_ensC3; do
  python -m dc.ens r_$N --ver v8 --models $N:1 --sets dev dev_uniform > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v2 title_only --sets dev dev_uniform > /dev/null
done
for N in s2_ensC2 s2_ensC3; do echo "== $N vs s2_ensC (tree-1 ensemble of f24)"; python -m dc.harness score c_$N --vs c_s2_ensC | grep -E 'ALL|bootstrap'; done
T=../data/s2/push_ensC2; rm -rf $T; mkdir -p $T
for X in $S; do cp ../data/preds/s2_ensC2/$X.npy $T/; cp ../data/feats/v8/$X.keys.npz $T/; done
ssh relay 'mkdir -p /vol/out/aws/s2/ens_m1C2'
for i in 1 2 3 4; do rsync -a $T/ relay:/vol/out/aws/s2/ens_m1C2/ && break; sleep 15; done
echo "REAUG2 M1 DONE $(date -u +%H:%M:%S)"
