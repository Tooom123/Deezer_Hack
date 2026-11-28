#!/usr/bin/env bash
# Modal stage 0 (fast path): download the raw challenge data straight from the organisers with a team download code
# (DL_CODE), rebuild the cache identical to the laptop's (pids from the seeded playlists.parquet) and the metadata.
set -e
D=/vol/data
mkdir -p $D/.done $D/val $D/cache $D/logs
step() { [ -f "$D/.done/$1" ] && { echo "skip $1"; return 1; }; echo "=== $1 $(date +%H:%M:%S)"; return 0; }
ok() { touch "$D/.done/$1"; }

if step seed_small; then          # the two things only the laptop has: validation draws and pid <-> playlist_id
  for KEY in $(ls /vol/seed | grep -E '^(val\+|cache\+playlists)' | sed -E 's/\.[0-9]{3}$//' | sort -u); do
    cat /vol/seed/$KEY.* > "$D/$(echo "$KEY" | tr '+' '/')"
  done
  ls -la $D/val $D/cache
  ok seed_small
fi
if step download; then
  echo "$DL_CODE" | python scripts/download-datasets.py --output /vol/raw | grep -v -i code
  find /vol/raw -maxdepth 3 | head -40
  ok download
fi
if step layout; then
  # the pipeline expects data/playlists/{train,test-input}/*.parquet and data/tracks/*.parquet
  for T in $(find /vol/raw -name '*.tar'); do tar -xf "$T" -C $D; done
  for P in $(find /vol/raw -name '*.parquet'); do
    REL=${P#/vol/raw/}; mkdir -p "$D/$(dirname "$REL")"; ln -sf "$P" "$D/$REL"
  done
  find $D/playlists $D/tracks -maxdepth 2 | head -30
  ok layout
fi
if step cache; then
  python -m dc.cache_from_raw
  ok cache
fi
echo "STAGE0 DONE $(date +%H:%M:%S)"
