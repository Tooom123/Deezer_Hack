# Machine 1 (light): build a finalist run from per-row predictions and send it to the hub.
#   env FIN_RUN (run name), FIN_MODELS ("name:w name:w ..."), FIN_REF (run to compare with on dev)
# Title-only queries come from the run FIN_TB (default tb_v0, the title back-off; tb_v1 = S5's learned re-ranker).
set -e
S="dev dev_uniform holdout test"
TB=${FIN_TB:-tb_v0}
python -m dc.ens ens_$FIN_RUN --ver v8 --models $FIN_MODELS --sets $S > /dev/null
python -m dc.compose_run $FIN_RUN ens_$FIN_RUN $TB title_only --sets $S > /dev/null
echo "== $FIN_RUN ($FIN_MODELS ; title only = $TB) vs $FIN_REF"; python -m dc.harness score $FIN_RUN --vs $FIN_REF | grep -E 'ALL|bootstrap|title_only'
rsync -a ../data/runs/$FIN_RUN relay:/vol/out/aws/runs/ || echo "relay unavailable: fetch the run with tools/gget.sh"
echo "FIN SENT $FIN_RUN $(date -u +%H:%M:%S)"
