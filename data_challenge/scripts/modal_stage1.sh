#!/usr/bin/env bash
# Modal stage 1: rebuild data/ from the seed (integer cache + frozen validation draws), enlarge rr_train to
# 100,000 playlists, regenerate every candidate file and the reference run. Idempotent (markers in data/.done/).
set -e
D=/vol/data
mkdir -p $D/.done $D/val $D/cache $D/meta $D/logs
step() { [ -f "$D/.done/$1" ] && { echo "skip $1"; return 1; }; echo "=== $1 $(date +%H:%M:%S)"; return 0; }
ok() { touch "$D/.done/$1"; }
unseed() {   # unseed <prefix regex>: rebuild every fully uploaded file whose key matches
  for C in $(ls /vol/seed2 | grep -E "^($1).*\.count$"); do
    KEY=${C%.count}; OUT="$D/$(echo "$KEY" | tr '+' '/')"
    [ -f "$OUT" ] || { cat /vol/seed2/$KEY.gz.* | gunzip > "$OUT.tmp" && mv "$OUT.tmp" "$OUT"; echo "unseeded $OUT"; }
  done
}

if step unseed1; then
  unseed 'val\+|cache\+'
  ls -la $D/val $D/cache
  [ -f $D/cache/interactions.parquet ] && [ -f $D/val/ctrl_full.npz ] || { echo "seed incomplete"; exit 3; }
  ok unseed1
fi
if step bases; then
  python -m dc.bases_from_cache
  EXTRA=70000 python -m dc.split_more
  python -m dc.build_inv
  ok bases
fi
if step gens; then
  python -m dc.gen_title
  python -m dc.gen_knn ref
  python -m dc.gen_knn_next
  python -m dc.gen_prefix
  python -m dc.make_run ref_v0 knn_ref
  python -m dc.harness score ref_v0
  python -m dc.harness ceiling knn_ref prefix --sets dev
  ok gens
fi
echo "STAGE1 DONE $(date +%H:%M:%S)"
