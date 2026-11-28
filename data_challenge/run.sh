#!/usr/bin/env bash
# Run a command from the repo root with uv on PATH.
#   bash data_challenge/run.sh <cmd...>            plain
#   LOG=name bash data_challenge/run.sh <cmd...>   also tee to data/logs/name.log
# From Windows:  wsl -- bash /home/wass/track2/Deezer_Hack/data_challenge/run.sh <cmd...>
#   (first arg "log:<name>" is a Windows-friendly way to set LOG)
export PATH="$HOME/.local/bin:$HOME/.cargo/bin:$PATH"
export UV_PROJECT="/home/wass/track2/Deezer_Hack/data_challenge"
export PYTHONUNBUFFERED=1
export PYTHONPATH="/home/wass/track2/Deezer_Hack/data_challenge"
cd /home/wass/track2/Deezer_Hack || exit 1
if [[ "$1" == log:* ]]; then LOG="${1#log:}"; shift; fi
if [[ -n "$LOG" ]]; then
  mkdir -p data/logs
  "$@" 2>&1 | tee "data/logs/$LOG.log"
  exit "${PIPESTATUS[0]}"
fi
exec "$@"
