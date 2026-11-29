# S2: three more seeds of the v2b recipe on GPU 0, then the seed average (rank average of 4 nets) alone and with m_lgb_v9p
set -e
P="--emb --cross --layers 3 --d 192 --heads 6 --epochs 25 --patience 8 --dev cuda:0 --predict dev dev_uniform holdout test"
for SD in 1 2 3; do python -m dc.s2_train s2_v2b_s$SD --seed $SD $P | grep --line-buffered -E 'best valid|Error'; done
S="dev dev_uniform"
NN="s2_v2b:1 s2_v2b_s1:1 s2_v2b_s2:1 s2_v2b_s3:1"
python -m dc.ens r_s2_x4 --ver v8 --models $NN --sets $S > /dev/null
python -m dc.compose_run c_s2_x4 r_s2_x4 ref_v0 title_only --sets $S > /dev/null
echo "== (a) 4 seeds alone vs m9p"; python -m dc.harness score c_s2_x4 --vs m9p | grep -E 'ALL|bootstrap'
python -m dc.ens rb_s2_x4 --ver v8 --models s2_v2b:1 s2_v2b_s1:1 s2_v2b_s2:1 s2_v2b_s3:1 m_lgb_v9p:4 --sets $S > /dev/null
python -m dc.compose_run cb_s2_x4 rb_s2_x4 ref_v0 title_only --sets $S > /dev/null
echo "== (b) 4 seeds (x1 each) + m_lgb_v9p x4 vs m9p"; python -m dc.harness score cb_s2_x4 --vs m9p | grep -E 'ALL|bootstrap'
python -m dc.ens rb6_s2_x4 --ver v8 --models s2_v2b:1 s2_v2b_s1:1 s2_v2b_s2:1 s2_v2b_s3:1 m_lgb_v9p:2.5 --sets $S > /dev/null
python -m dc.compose_run cb6_s2_x4 rb6_s2_x4 ref_v0 title_only --sets $S > /dev/null
echo "== (b') 4 seeds + m_lgb_v9p x2.5 vs m9p"; python -m dc.harness score cb6_s2_x4 --vs m9p | grep -E 'ALL|bootstrap'
echo "S2SEEDS DONE"
