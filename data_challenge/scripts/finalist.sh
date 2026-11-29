#!/usr/bin/env bash
# Laptop: confirm a finalist produced in the GPU tree and write its CSV.
#   bash scripts/finalist.sh <run> <reference run> <csv tag> "<what the finalist is, one line, ASCII>"
# Pulls the run from the hub (/out/aws/runs), scores it on dev against the reference, opens holdout ONCE for this
# comparison (logged in submissions/HOLDOUT.md), writes submissions/<date>_<run>_<tag>.csv and validates it.
set -e
RUN=$1; REF=$2; TAG=$3; WHAT=$4
R="bash /home/wass/track2/Deezer_Hack/data_challenge/run.sh"
bash /home/wass/track2/Deezer_Hack/data_challenge/scripts/pull_aws_runs.sh $RUN | grep -v 'f11 (submitted'
CSV=data_challenge/submissions/$(date +%Y-%m-%d)_${RUN}_${TAG}.csv
echo "== dev: $RUN vs $REF"; $R uv run python -m dc.harness score $RUN --vs $REF | grep -E 'ALL|bootstrap|title|notitle'
echo "== holdout: $RUN vs $REF"
$R uv run python -m dc.harness holdout $RUN --vs $REF --reason "finaliste fige $RUN = $WHAT ; contre $REF (meilleur CSV precedent)" | grep -E 'ALL|bootstrap|title|notitle'
$R uv run python -m dc.make_csv $RUN $CSV
$R uv run --with pyarrow python data_challenge/validate_submission.py $CSV
date +%H:%M:%S
