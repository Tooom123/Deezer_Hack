#!/usr/bin/env bash
# Resume the upload: rr_train feature matrix only.
export PATH="$HOME/.local/bin:$PATH"
cd /home/wass/track2/Deezer_Hack/data_challenge
T0=$(date +%s)
uv run --with modal modal volume put --force deezcovery-dc ../data/feats/v2/rr_train.X.npy /feats/v2/rr_train.X.npy > /dev/null
echo "$(date +%H:%M:%S) uploaded rr_train.X.npy in $(( $(date +%s) - T0 )) s"
uv run --with modal modal volume ls deezcovery-dc /feats/v2
