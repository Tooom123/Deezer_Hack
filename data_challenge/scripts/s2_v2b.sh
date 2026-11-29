# S2 v2b: v1a trained longer (25 epochs) ; then v1a with a double weight in the blend
set -e
python -m dc.s2_train s2_v2b --emb --cross --layers 3 --d 192 --heads 6 --epochs 25 --patience 8 --dev cuda:1 --predict dev dev_uniform holdout test
bash scripts/s2_eval.sh s2_v2b
python -m dc.ens rb2_s2_v1a --ver v8 --models s2_v1a:2 m_lgb_v9p:1 --sets dev dev_uniform > /dev/null
python -m dc.compose_run cb2_s2_v1a rb2_s2_v1a ref_v0 title_only --sets dev dev_uniform > /dev/null
echo "== (b2) s2_v1a x2 + m_lgb_v9p vs m9p"; python -m dc.harness score cb2_s2_v1a --vs m9p | grep -E 'ALL|bootstrap'
echo "S2V2B DONE"
