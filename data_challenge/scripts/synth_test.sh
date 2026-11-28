#!/usr/bin/env bash
# End-to-end smoke test of the synthetic data path, in a throwaway copy outside the repo (never touches the real data/).
set -e
export PATH="$HOME/.local/bin:$PATH"
T=/home/wass/track2/synthtest/Deezer_Hack
rm -rf /home/wass/track2/synthtest
mkdir -p "$T"
cp -r /home/wass/track2/Deezer_Hack/data_challenge "$T/"
rm -rf "$T/data_challenge/submissions"/*.csv
cd "$T/data_challenge"
export PYTHONPATH="$T/data_challenge" PYTHONUNBUFFERED=1
PY=/home/wass/track2/Deezer_Hack/data_challenge/.venv/bin/python
time env SYN_PLAYLISTS=${SYN_PLAYLISTS:-100000} SYN_TRACKS=${SYN_TRACKS:-120000} $PY -m dc.synth
$PY -m dc.split
$PY -m dc.build_inv
$PY -m dc.build_meta
$PY -m dc.gen_title dev dev_uniform test
$PY -m dc.gen_knn ref dev dev_uniform test
$PY -m dc.make_run ref_v0 knn_ref --sets dev dev_uniform test
$PY -m dc.harness score ref_v0 --sets dev
$PY -m dc.harness ceiling knn_ref title_exact --sets dev
$PY -m dc.make_csv ref_v0 "$T/data_challenge/submissions/synth.csv"
$PY "$T/data_challenge/validate_submission.py" "$T/data_challenge/submissions/synth.csv"
