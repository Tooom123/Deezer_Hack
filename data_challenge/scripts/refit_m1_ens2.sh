# FINAL REFIT, machine 1, assembly that does not wait for every network: two of the six refit streams (rf4, rf5) ran
# out of GPU memory at start (only two trainings per GPU fit with the extra queries), so four generation-3 networks
# are refitted late or not at all. Waits for the three long streams (rf0, rf1, rf2), then averages every refitted
# generation-3 network that exists at that time (s2_g3BCR), builds s2_ensCR = g3BCR x2 + hAC + ycAC + m_lgb_v9h3 for
# holdout and test, and sends it with the tree-1 row keys to the hub (ens_m1CR).
set -e
for P in $(pgrep -f 'jobs/rfens\.'); do pkill -P $P || true; kill $P || true; done
for i in 0 1 2; do until grep -q 'REFIT STREAM DONE' /data/logs/rf$i.log 2>/dev/null; do sleep 10; done; done
S="holdout test"
G3=""
for N in $(for i in 500 501 502 503 504 505 506 507 508 509 510 511; do echo s2_g3_s${i}CR; done) s2_g3s_s500CR s2_g3s_s501CR s2_g3s_s502CR; do
  [ -f ../data/preds/$N/test.npy ] && [ -f ../data/preds/$N/holdout.npy ] && G3="$G3 $N"
done
echo "refitted generation-3 networks used: $(echo $G3 | wc -w) :$G3"
python -m dc.s2_avg s2_g3BCR $G3 --sets $S > /dev/null
python -m dc.s2_avg s2_ensCR --rank s2_g3BCR:2 s2_hAC:1 s2_ycAC:1 m_lgb_v9h3:1 --sets $S > /dev/null
T=../data/s2/push_ensCR; rm -rf $T; mkdir -p $T
for X in $S; do cp ../data/preds/s2_ensCR/$X.npy $T/; cp ../data/feats/v8/$X.keys.npz $T/; done
ssh relay 'mkdir -p /vol/out/aws/s2/ens_m1CR'
for i in 1 2 3 4; do rsync -a $T/ relay:/vol/out/aws/s2/ens_m1CR/ && break; sleep 15; done
echo "REFIT M1 DONE $(date -u +%H:%M:%S)"
