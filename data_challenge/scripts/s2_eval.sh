# S2: the dev numbers of one model ($1): (a) alone vs m9p, (b) rank-average blend with m_lgb_v9p vs m9p (title_only
# from ref_v0 on both sides), (d) blend $M x2 + m_lgb_v9s, title_only from tb_v0, vs the finalist f15w2.
M=$1; WT=${2:-1}
S="dev dev_uniform"
python -m dc.ens r_$M --ver v8 --models $M:1 --sets $S > /dev/null
python -m dc.compose_run c_$M r_$M ref_v0 title_only --sets $S > /dev/null
echo "== (a) $M alone vs m9p"; python -m dc.harness score c_$M --vs m9p | grep -E 'ALL|bootstrap'
python -m dc.ens rb_$M --ver v8 --models $M:$WT m_lgb_v9p:1 --sets $S > /dev/null
python -m dc.compose_run cb_$M rb_$M ref_v0 title_only --sets $S > /dev/null
echo "== (b) $M x$WT + m_lgb_v9p vs m9p"; python -m dc.harness score cb_$M --vs m9p | grep -E 'ALL|bootstrap'
python -m dc.ens rd_$M --ver v8 --models $M:2 m_lgb_v9s:1 --sets $S > /dev/null
python -m dc.compose_run cd_$M rd_$M tb_v0 title_only --sets $S > /dev/null
echo "== (d) $M x2 + m_lgb_v9s vs f15w2"; python -m dc.harness score cd_$M --vs f15w2 | grep -E 'ALL|bootstrap'
python -m dc.ens rf_$M --ver v8 --models $M:1 m_lgb_v9w:1 --sets $S > /dev/null
python -m dc.compose_run cf_$M rf_$M tb_v0 title_only --sets $S > /dev/null
echo "== (f) $M x1 + m_lgb_v9w x1 vs f16w2"; python -m dc.harness score cf_$M --vs f16w2 | grep -E 'ALL|bootstrap'
python -m dc.compose_run cg_$M r_$M tb_v0 title_only --sets $S > /dev/null
echo "== (g) $M alone (tb_v0) vs f16w2"; python -m dc.harness score cg_$M --vs f16w2 | grep -E 'ALL|bootstrap'
echo "S2EVAL $M DONE"
