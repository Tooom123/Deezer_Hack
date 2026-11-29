# FINAL REFIT, machine 1, assembly — NOT TO BE LAUNCHED WITHOUT THE USER'S EXPLICIT AGREEMENT.
# Waits for the six refit streams (jobs rf0..rf5, scripts/refit_m1.sh), then rebuilds the tree-1 ensemble of f24
# from the refitted augmented networks, for holdout and test only: s2_ensCR = rank average g3BCR x2 + hACR + ycACR
# + m_lgb_v9h3 (the trees are not refitted), and sends it with the tree-1 row keys to the hub for machine 2.
set -e
for i in 0 1 2 3 4 5; do until grep -q 'REFIT STREAM DONE' /data/logs/rf$i.log 2>/dev/null; do sleep 20; done; done
S="holdout test"
G3=$(for i in 500 501 502 503 504 505 506 507 508 509 510 511; do echo s2_g3_s${i}CR; done; for i in 500 501 502; do echo s2_g3s_s${i}CR; done)
H=$(for i in 300 301 302 303 304 305 306 307 308 309 310 311; do echo s2_h_s${i}CR; done)
YC=$(for i in 0 1 2 3 4 5 6 7 8; do echo s2_yc_s${i}CR; done)
python -m dc.s2_avg s2_g3BCR $G3 --sets $S > /dev/null
python -m dc.s2_avg s2_hACR $H --sets $S > /dev/null
python -m dc.s2_avg s2_ycACR $YC --sets $S > /dev/null
python -m dc.s2_avg s2_ensCR --rank s2_g3BCR:2 s2_hACR:1 s2_ycACR:1 m_lgb_v9h3:1 --sets $S > /dev/null
T=../data/s2/push_ensCR; rm -rf $T; mkdir -p $T
for X in $S; do cp ../data/preds/s2_ensCR/$X.npy $T/; cp ../data/feats/v8/$X.keys.npz $T/; done
ssh relay 'mkdir -p /vol/out/aws/s2/ens_m1CR'
for i in 1 2 3 4; do rsync -a $T/ relay:/vol/out/aws/s2/ens_m1CR/ && break; sleep 15; done
echo "REFIT M1 DONE $(date -u +%H:%M:%S)"
