#!/usr/bin/env bash
# Launch a command fully detached (survives the end of the calling session). Output: data/logs/<name>.log
#   bash scripts/bg.sh <name> <cmd...>
name="$1"; shift
mkdir -p /home/wass/track2/Deezer_Hack/data/logs
setsid nohup bash /home/wass/track2/Deezer_Hack/data_challenge/run.sh "$@" > "/home/wass/track2/Deezer_Hack/data/logs/$name.log" 2>&1 < /dev/null &
disown
echo "started $name (pid $!)"
