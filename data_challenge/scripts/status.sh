#!/usr/bin/env bash
# Hourly status: time, public leaderboard, memory, running jobs.
date
curl -s -m 20 https://hackdeezer.unaite.fr/web/leaderboard | python3 -c '
import json, sys, datetime
d = json.load(sys.stdin)
for e in d["entries"]:
    t = e.get("last_submitted_at")
    print(e.get("rank"), e["team_name"], e["score"], e["ndcg"], e["recall"],
          datetime.datetime.fromtimestamp(t).strftime("%H:%M") if t else "")
'
free -m | head -2
pgrep -af "python -m dc\." | cut -c1-120
