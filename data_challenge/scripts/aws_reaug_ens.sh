# Machine 1: assembly of the augmented tree-1 networks. Waits for the six streams (jobs ra0..ra5), rebuilds the
# ensemble of f22 with them (s2_ensC = rank average g3BC x2 + hAC + ycAC + m_lgb_v9h3), compares it with the
# ensemble without augmentation (f22, same title-only run) on dev, and sends it with the row keys to the hub.
set -e
for i in 0 1 2 3 4 5; do until grep -q 'REAUG STREAM DONE' /data/logs/ra$i.log 2>/dev/null; do sleep 20; done; done
S="dev dev_uniform holdout test"
G3=$(for i in 500 501 502 503 504 505 506 507 508 509 510 511; do echo s2_g3_s${i}C; done; for i in 500 501 502; do echo s2_g3s_s${i}C; done)
H=$(for i in 300 301 302 303 304 305 306 307 308 309 310 311; do echo s2_h_s${i}C; done)
YC=$(for i in 0 1 2 3 4 5 6 7 8; do echo s2_yc_s${i}C; done)
python -m dc.s2_avg s2_g3BC $G3 --sets $S > /dev/null
python -m dc.s2_avg s2_hAC $H --sets $S > /dev/null
python -m dc.s2_avg s2_ycAC $YC --sets $S > /dev/null
python -m dc.s2_avg s2_ensC --rank s2_g3BC:2 s2_hAC:1 s2_ycAC:1 m_lgb_v9h3:1 --sets $S > /dev/null
t() { N=$1; shift; python -m dc.ens r_$N --ver v8 --models "$@" --sets $S > /dev/null
  python -m dc.compose_run c_$N r_$N tb_v2 title_only --sets $S > /dev/null
  echo "== $N = $* vs f22"; python -m dc.harness score c_$N --vs f22 | grep -E 'ALL|bootstrap'; }
t z_c s2_ensC:1
t z_cb s2_ensC:1 s2_ens:1
T=../data/s2/push_ensC; rm -rf $T; mkdir -p $T
for X in $S; do cp ../data/preds/s2_ensC/$X.npy $T/; cp ../data/feats/v8/$X.keys.npz $T/; done
ssh relay 'mkdir -p /vol/out/aws/s2/ens_m1C'
for i in 1 2 3 4; do rsync -a $T/ relay:/vol/out/aws/s2/ens_m1C/ && break; sleep 15; done
echo "REAUG M1 DONE $(date -u +%H:%M:%S)"
