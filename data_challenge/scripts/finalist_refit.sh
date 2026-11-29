#!/usr/bin/env bash
# Laptop: measure the final refit (run f23R, networks retrained on rr_train + dev + dev_uniform; holdout and test only)
# against the retained run f23 with ONE opening of holdout, then write and validate its CSV. dev cannot judge it.
# Only after the user's agreement to the refit (see « Décisions en attente » in submissions/LOG.md).
#   bash scripts/finalist_refit.sh [run, default f23R] [reference, default f23]
set -e
RUN=${1:-f23R}; REF=${2:-f23}
D=/home/wass/track2/Deezer_Hack; cd $D
R="bash $D/data_challenge/run.sh"
read -r HOST PORT < <(head -1 ~/.dc_relay)
SSH="ssh -p $PORT -i $HOME/.ssh/dc_hack -o UserKnownHostsFile=$HOME/.ssh/known_hosts_relay -o StrictHostKeyChecking=yes -o ConnectTimeout=20"
mkdir -p data/runs/$RUN
rsync -a -e "$SSH" root@$HOST:/vol/out/aws/runs/$RUN/ data/runs/$RUN/
ls data/runs/$RUN | tr '\n' ' '; echo
CSV=data_challenge/submissions/$(date +%Y-%m-%d)_${RUN}_refit.csv
echo "== holdout: $RUN vs $REF"
$R uv run python -m dc.harness holdout $RUN --vs $REF --reason "reentrainement final $RUN = memes reseaux que $REF reentraines sur rr_train + dev + dev_uniform (accord de l'utilisateur) ; contre $REF" | grep -E 'ALL|bootstrap|title|notitle'
$R uv run python -m dc.make_csv $RUN $CSV
$R uv run --with pyarrow python data_challenge/validate_submission.py $CSV
date +%H:%M:%S
