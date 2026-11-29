#!/usr/bin/env bash
# End-of-race check: which finalist runs exist locally (and for which sets), README, f24Rx journal entry.
cd /home/wass/track2/Deezer_Hack
for r in f20 f22 f23 f24 f24Rx f25 f26; do echo "$r: $(ls data/runs/$r 2>/dev/null | tr '\n' ' ')"; done
ls -la data_challenge/README.md
grep -n 'f24Rx' data_challenge/submissions/LOG.md | head -2 | cut -c1-1800
