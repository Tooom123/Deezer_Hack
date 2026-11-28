#!/usr/bin/env bash
# Laptop helpers for Modal jobs.
#   bash scripts/mrun.sh start <script.sh> [--gpu]     deploy the app, then spawn the script on it (detached)
#   bash scripts/mrun.sh log <name> [lines]            print the tail of /out/<name>.log from the volume
#   bash scripts/mrun.sh ls [path]                     list a volume path
#   bash scripts/mrun.sh applog [lines]                tail of the app logs
export PATH="$HOME/.local/bin:$PATH"
cd /home/wass/track2/Deezer_Hack/data_challenge
M="uv run --with modal modal"
case "$1" in
  start) shift
         $M deploy dc/modal_pipe.py 2>&1 | grep -iE 'error|deployed' | head -3
         uv run --with modal python scripts/mspawn.py "$@" ;;
  log) T=$(mktemp -d); $M volume get --force deezcovery-dc "/out/$2.log" "$T/" 2>&1 | grep -i error; tail -n "${3:-25}" "$T/$2.log"; rm -rf "$T" ;;
  ls) $M volume ls deezcovery-dc "${2:-/}" ;;
  applog) timeout 25 $M app logs deezcovery-pipe 2>&1 | tail -n "${2:-20}" ;;
esac
