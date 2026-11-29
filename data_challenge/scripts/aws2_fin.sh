# Machine 2, 1,000-candidate tree (/data/t2): build a finalist run from per-row predictions of that tree (S2's
# generation-4 networks, and the machine-1 ensemble reported on these rows by dc/s2_map.py) and send it to the hub.
#   env FIN_RUN, FIN_MODELS ("name:w ..."), FIN_REF (run to compare with on dev), FIN_TB (title-only run, default tb_v2)
set -e
cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD
S="dev dev_uniform holdout test"
TB=${FIN_TB:-tb_v2}
for R in $TB $FIN_REF; do [ -f ../data/runs/$R/test.parquet ] || rsync -a relay:/vol/out/aws/runs/$R ../data/runs/; done
python -m dc.ens ens_$FIN_RUN --ver v8 --models $FIN_MODELS --sets $S > /dev/null
python -m dc.compose_run $FIN_RUN ens_$FIN_RUN $TB title_only --sets $S > /dev/null
echo "== $FIN_RUN ($FIN_MODELS ; title only = $TB) vs $FIN_REF"; python -m dc.harness score $FIN_RUN --vs $FIN_REF | grep -E 'ALL|bootstrap|title_only'
for i in 1 2 3 4; do rsync -a ../data/runs/$FIN_RUN relay:/vol/out/aws/runs/ && break; sleep 15; done
echo "FIN SENT $FIN_RUN $(date -u +%H:%M:%S)"
