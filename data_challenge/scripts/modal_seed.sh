#!/usr/bin/env bash
# Seed the private Modal volume with the compact inputs of the pipeline (team-approved on 28/11 18:45), smallest
# and most urgent first; the 1 GB embedding matrix goes last. Files are gzip-compressed, cut in 30 MB pieces and
# each piece is retried (slow, unstable uplink). Re-running skips pieces already there. `.gz.NNN` on the volume.
export PATH="$HOME/.local/bin:$PATH"
cd /home/wass/track2/Deezer_Hack/data_challenge
M="uv run --with modal modal"
D=/home/wass/track2/Deezer_Hack/data
TMP=$(mktemp -d)
HAVE=$($M volume ls deezcovery-dc /seed2 2>/dev/null)
for F in val/ctrl_full.npz val/heldout_pids.npy val/dev.parquet val/dev_hidden.parquet val/dev_uniform.parquet \
         val/dev_uniform_hidden.parquet val/holdout.parquet val/holdout_hidden.parquet val/lock.parquet \
         val/lock_hidden.parquet val/rr_train.parquet val/rr_train_hidden.parquet val/test.parquet \
         cache/playlists.parquet cache/interactions.parquet \
         meta/artist.npy meta/album.npy meta/poprank.npy meta/cf_norm.npy meta/cf.npy; do
  KEY=$(echo "$F" | tr '/' '+')
  rm -f "$TMP"/*
  gzip -1 -c "$D/$F" | split -b 30M -d -a 3 - "$TMP/$KEY.gz."
  NP=$(ls "$TMP" | wc -l)
  for P in "$TMP"/*; do
    N=$(basename "$P")
    if echo "$HAVE" | grep -q "$N\$"; then continue; fi
    for TRY in 1 2 3 4 5 6 7 8 9 10; do
      OUT=$($M volume put --force deezcovery-dc "$P" "/seed2/$N" 2>&1) && ! echo "$OUT" | grep -q Error && break
      sleep 5
    done
    echo "$(date +%H:%M:%S) $N (of $NP)"
  done
  echo "$NP" > "$TMP/$KEY.count"; $M volume put --force deezcovery-dc "$TMP/$KEY.count" "/seed2/$KEY.count" > /dev/null 2>&1
  echo "$(date +%H:%M:%S) COMPLETE $F"
done
rm -rf "$TMP"
echo "SEED DONE $(date +%H:%M:%S)"
