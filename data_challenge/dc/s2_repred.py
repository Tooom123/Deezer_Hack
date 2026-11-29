"""S2: re-write the predictions of finished nets from their saved weights (data/models/<name>.pt + .json args).

  python -m dc.s2_repred <dev cuda:N> <name> [<name> ...]
"""
import json
import subprocess
import sys

from dc.common import MODELS

dev = sys.argv[1]
for name in sys.argv[2:]:
    a = json.loads((MODELS / f"{name}.json").read_text())["args"]
    cmd = [sys.executable, "-m", "dc.s2_train", name, "--predict-only", "--dev", dev, "--k", str(a["k"]),
           "--layers", str(a["layers"]), "--d", str(a["d"]), "--heads", str(a["heads"]),
           "--predict", "dev", "dev_uniform", "holdout", "test"]
    for f in ("emb", "cross", "ids"):
        if a.get(f):
            cmd.append(f"--{f}")
    if a.get("nnp"):
        cmd += ["--nnp", a["nnp"]]
    if a.get("fold", -1) >= 0:
        cmd += ["--fold", str(a["fold"]), "--nfold", str(a["nfold"])]
    if a.get("vec"):
        cmd += ["--vec", a["vec"]]
    if a.get("data"):
        cmd += ["--data", a["data"]]
    subprocess.run(cmd, check=True)
