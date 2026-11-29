#!/usr/bin/env bash
# Laptop (one heavy local job: data/.heavy.lock): fetch the list of needed tracks from the hub, fit the PCA of the
# audio embeddings and print the cosine check (step `fit`), or write the reduced arrays (step `project`).
#   bash scripts/audio_local.sh fit | project
set -e
export PATH="$HOME/.local/bin:$PATH"
D=/home/wass/track2/Deezer_Hack/data
R="bash /home/wass/track2/Deezer_Hack/data_challenge/run.sh"
cd /home/wass/track2/Deezer_Hack/data_challenge
if [ ! -f $D/need_tids.npy ]; then
  uv run --with modal modal volume get --force deezcovery-dc /out/aws/need_tids.npy $D/ 2>&1 | tr '\r' '\n' | grep -iE 'error' || true
fi
ls -la $D/need_tids.npy | awk '{print $5, "bytes need_tids.npy"}'
while [ -f $D/.heavy.lock ]; do sleep 10; done
touch $D/.heavy.lock; trap 'rm -f /home/wass/track2/Deezer_Hack/data/.heavy.lock' EXIT
$R uv run python -m dc.audio_reduce $1 2>&1 | grep -v -i warn
free -m | sed -n 2p | awk '{print "ram used/available MB:", $3, $7}'
date +%H:%M:%S
