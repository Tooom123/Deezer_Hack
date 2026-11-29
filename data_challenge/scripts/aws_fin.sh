# Machine 1 (light): build a finalist run from per-row predictions and send it to the hub.
#   env FIN_RUN (run name), FIN_MODELS ("name:w name:w ..."), FIN_REF (run to compare with on dev)
# Title-only queries always come from the title back-off run tb_v0.
set -e
S="dev dev_uniform holdout test"
python -m dc.ens ens_$FIN_RUN --ver v8 --models $FIN_MODELS --sets $S > /dev/null
python -m dc.compose_run $FIN_RUN ens_$FIN_RUN tb_v0 title_only --sets $S > /dev/null
echo "== $FIN_RUN ($FIN_MODELS) vs $FIN_REF"; python -m dc.harness score $FIN_RUN --vs $FIN_REF | grep -E 'ALL|bootstrap'
rsync -a ../data/runs/$FIN_RUN relay:/vol/out/aws/runs/ || echo "relay unavailable: fetch the run with tools/gget.sh"
echo "FIN SENT $FIN_RUN $(date -u +%H:%M:%S)"
