#!/usr/bin/env bash
# Seed the private Modal volume with the compact inputs of the pipeline (team-approved on 28/11 18:45):
# integer cache of the playlists, frozen validation draws, track metadata arrays. Files are cut in 60 MB pieces
# and each piece is retried, because the venue wifi resets long uploads. Re-running skips pieces already there.
export PATH="$HOME/.local/bin:$PATH"
cd /home/wass/track2/Deezer_Hack/data_challenge
M="uv run --with modal modal"
D=/home/wass/track2/Deezer_Hack/data
TMP=$(mktemp -d)
HAVE=$($M volume ls deezcovery-dc /seed 2>/dev/null)
for F in val/dev.parquet val/dev_hidden.parquet val/dev_uniform.parquet val/dev_uniform_hidden.parquet \
         val/holdout.parquet val/holdout_hidden.parquet val/lock.parquet val/lock_hidden.parquet \
         val/rr_train.parquet val/rr_train_hidden.parquet val/test.parquet val/heldout_pids.npy \
         cache/playlists.parquet cache/interactions.parquet cache/tracks_dict.parquet \
         meta/artist.npy meta/album.npy meta/poprank.npy meta/cf_norm.npy meta/cf.npy \
         playlists/train/playlists_train-controls-v1.parquet \
         playlists/test-input/playlists_test_input-000000000000.parquet \
         playlists/test-input/playlists_test_input-controls-v1.parquet; do
  KEY=$(echo "$F" | tr '/' '+')
  rm -f "$TMP"/*
  split -b 60M -d -a 3 "$D/$F" "$TMP/$KEY."
  for P in "$TMP"/*; do
    N=$(basename "$P")
    if echo "$HAVE" | grep -q "seed/$N\$"; then continue; fi
    for TRY in 1 2 3 4 5 6 7 8; do
      OUT=$($M volume put --force deezcovery-dc "$P" "/seed/$N" 2>&1) && ! echo "$OUT" | grep -q Error && break
      sleep 5
    done
    echo "$(date +%H:%M:%S) $N"
  done
done
rm -rf "$TMP"
echo "SEED DONE $(date +%H:%M:%S)"
