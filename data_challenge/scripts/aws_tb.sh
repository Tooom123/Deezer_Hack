# Machine 1 (CPU, light): the explorer's title back-off generator for "title only" queries (dc/gen_title_backoff.py),
# rebuilt in this tree, then compared on dev with the exact-title counting inside the current best run (f13a).
set -e
S="dev dev_uniform holdout test"
python -m dc.gen_title_backoff $S
python -m dc.make_run tb_v0 x_title_backoff --sets $S
python -m dc.compose_run f13a_tb f13a tb_v0 title_only --sets $S > /dev/null
echo "== f13a with the title back-off on title-only queries vs f13a"
python -m dc.harness score f13a_tb --vs f13a | grep -E 'ALL|bootstrap|title_only'
echo "TB DONE $(date -u +%H:%M:%S)"
