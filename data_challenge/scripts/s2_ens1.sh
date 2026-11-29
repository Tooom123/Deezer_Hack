# S2: deliver preds/s2_ens = rank average of s2_w2 (2 nets on v9w) and s2_p19 (19 nets on v9p), check vs f15w2
set -e
S="dev dev_uniform"
python -m dc.s2_avg s2_ens --rank s2_w2:1 s2_p19:1
python -m dc.ens r_s2_ens --ver v8 --models s2_ens:1 --sets $S > /dev/null
python -m dc.compose_run c_s2_ens r_s2_ens tb_v0 title_only --sets $S > /dev/null
echo "== s2_ens vs f15w2"; python -m dc.harness score c_s2_ens --vs f15w2 | grep -E 'ALL|bootstrap'
echo "S2ENS1 DONE"
