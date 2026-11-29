#!/usr/bin/env bash
# Finalist f14c (run produced in the GPU tree, scored here) = second pass m_lgb_v9s (v9p + list-context block st built
# on the out-of-fold first pass, dc/stack_feats.py), with the title back-off generator (dc/gen_title_backoff.py, run
# tb_v0) on title-only queries. Reference: f13a (best CSV so far).   bash scripts/f14_final.sh [run, default f14c]
set -e
RUN=${1:-f14c}
R="bash /home/wass/track2/Deezer_Hack/data_challenge/run.sh"
bash /home/wass/track2/Deezer_Hack/data_challenge/scripts/pull_aws_runs.sh $RUN | grep -v 'f11 (submitted'
CSV=data_challenge/submissions/2026-11-29_${RUN}_stack.csv
echo "== dev: $RUN vs f13a"; $R uv run python -m dc.harness score $RUN --vs f13a | grep -E 'ALL|bootstrap|title|notitle'
$R uv run python -m dc.harness holdout $RUN --vs f13a --reason "finaliste fige $RUN = second passage m_lgb_v9s (v9p + contexte de liste sur la premiere passe hors echantillon) + generateur de repli par mots du titre sur titre seul, contre f13a (meilleur CSV precedent)" | grep -E 'ALL|bootstrap|title|notitle'
$R uv run python -m dc.make_csv $RUN $CSV
$R uv run --with pyarrow python data_challenge/validate_submission.py $CSV
date +%H:%M:%S
