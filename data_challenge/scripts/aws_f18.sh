# Machine 1: (1) finalist f18 = S2's delivery (preds/s2_ens = average of 17 listwise networks trained on the v9w
# features) x1 + tree second pass m_lgb_v9y x1, title back-off on title-only queries; against f17w3 on dev.
# (2) S1's neural scorer in the tree second pass: v9u = v9y + s1_ens (average of 4 hybrid prefix scorers, 0.176 alone),
# against m9y; then the blend with s2_ens.
set -e
S="dev dev_uniform holdout test"
python -m dc.ens ens_f18 --ver v8 --models s2_ens:1 m_lgb_v9y:1 --sets $S > /dev/null
python -m dc.compose_run f18 ens_f18 tb_v0 title_only --sets $S > /dev/null
echo "== f18 (s2_ens x1 + m_lgb_v9y x1) vs f17w3"; python -m dc.harness score f18 --vs f17w3 | grep -E 'ALL|bootstrap'
rsync -a ../data/runs/f18 relay:/vol/out/aws/runs/
echo "F18 SENT $(date -u +%H:%M:%S)"
for i in 1 2 3 4; do rsync -a relay:/vol/out/aws/nn/s1_ens ../data/nn/ && break; sleep 15; done
ls -la ../data/nn/s1_ens/ | tail -5
export LGB_THREADS=40 NN_NAMES="nnp1 ease_l3000 ease_l300 x_cknn_vote x_cknn_item s1_ens" V9_RAW="px st prf tk" V9_DST=v9u
python -m dc.feats9 rr_train $S
python -m dc.rerank m_lgb_v9u --ver v9u --objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000 --predict $S | grep --line-buffered -E 'train:|best iteration|gain'
python -m dc.compose_run m9u m_lgb_v9u ref_v0 title_only --sets $S > /dev/null
echo "== m9u (v9y + s1_ens) vs m9y"; python -m dc.harness score m9u --vs m9y | grep -E 'ALL|bootstrap|title|notitle'
python -m dc.ens ens_f19 --ver v8 --models s2_ens:1 m_lgb_v9u:1 --sets $S > /dev/null
python -m dc.compose_run f19 ens_f19 tb_v0 title_only --sets $S > /dev/null
echo "== f19 (s2_ens x1 + m_lgb_v9u x1) vs f18"; python -m dc.harness score f19 --vs f18 | grep -E 'ALL|bootstrap'
rsync -a ../data/runs/f19 ../data/runs/m9u relay:/vol/out/aws/runs/
echo "F19 SENT $(date -u +%H:%M:%S)"
