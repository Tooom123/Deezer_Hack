#!/usr/bin/env bash
# Upload re-ranker feature matrices (numeric features, integer ids, labels; no song ids, no raw data) to the Modal volume.
set -e
export PATH="$HOME/.local/bin:$PATH"
cd /home/wass/track2/Deezer_Hack/data_challenge
M="uv run --with modal modal"
$M volume create deezcovery-dc 2>/dev/null || true
VER=${VER:-v2}
for S in dev holdout test dev_uniform rr_train; do
  for F in keys.npz X.npy; do
    T0=$(date +%s)
    $M volume put --force deezcovery-dc ../data/feats/$VER/$S.$F /feats/$VER/$S.$F > /dev/null
    SZ=$(stat -c %s ../data/feats/$VER/$S.$F)
    echo "$(date +%H:%M:%S) uploaded $S.$F $((SZ / 1000000)) MB in $(( $(date +%s) - T0 )) s"
  done
done
