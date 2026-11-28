#!/usr/bin/env bash
# Push the v6-only columns (39..77) of every set to Modal in compressed chunks; the v2 columns are already there.
R="bash /home/wass/track2/Deezer_Hack/data_challenge/run.sh"
for S in rr_train dev holdout test dev_uniform; do
  $R uv run --with modal python -m dc.modal_push v6 $S 39 77 || echo "FAILED $S"
done
$R uv run --with modal modal volume ls deezcovery-dc /feats/v6
