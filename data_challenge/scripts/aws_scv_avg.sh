# Machine 1 (light): nn/scv = mean of the two Mult-VAE jobs (scva = seeds 0 1, scvb = seeds 2 3), written when both
# have finished. NaN stays NaN (same rows in both: track outside the 250,000, or no visible track).
set -e
until grep -q 'SCV JOB DONE' /data/logs/scva.log && grep -q 'SCV JOB DONE' /data/logs/scvb.log; do sleep 20; done
python - <<'EOF'
import numpy as np
from dc.common import DATA
d = DATA / "nn" / "scv_build"; d.mkdir(parents=True, exist_ok=True)
for s in "dev rr_train dev_uniform holdout test".split():
    a, b = np.load(DATA / "nn" / "scva" / f"{s}.npy"), np.load(DATA / "nn" / "scvb" / f"{s}.npy")
    np.save(d / f"{s}.npy", ((a.astype(np.float64) + b) / 2).astype(np.float32))
    print(s, len(a), "rows, without score", round(float(np.isnan(a).mean()), 3), flush=True)
EOF
mv ../data/nn/scv_build ../data/nn/scv
grep -h 'order alone' /data/logs/scva.log /data/logs/scvb.log
echo "SCV AVG DONE $(date -u +%H:%M:%S)"
