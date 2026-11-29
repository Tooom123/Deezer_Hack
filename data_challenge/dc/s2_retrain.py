"""S2 final refit: retrain finished nets with the same arguments and seed on rr_train + dev + dev_uniform (early stopping
still on the last 3,000 rr_train queries), as <name>R, predicting holdout and test only (their dev predictions would be
meaningless).   python -m dc.s2_retrain <cuda:N> <name> [<name> ...]
"""
import json
import subprocess
import sys

from dc.common import MODELS

dev = sys.argv[1]
for name in sys.argv[2:]:
    a = json.loads((MODELS / f"{name}.json").read_text())["args"]
    cmd = [sys.executable, "-m", "dc.s2_train", name + "R", "--dev", dev, "--extra-train", "dev", "dev_uniform",
           "--predict", "holdout", "test"]
    for k in ("k", "layers", "d", "heads", "drop", "lr", "wd", "bs", "epochs", "evals_per_epoch", "patience", "seed",
              "n_train", "n_valid"):
        cmd += ["--" + k.replace("_", "-"), str(a[k])]
    if a.get("cdrop"):                                             # networks trained with candidate dropout keep it
        cmd += ["--cdrop", str(a["cdrop"])]
    for f in ("emb", "cross", "ids"):
        if a.get(f):
            cmd.append(f"--{f}")
    for f in ("nnp", "vec", "data"):
        if a.get(f):
            cmd += [f"--{f}", a[f]]
    print(" ".join(cmd[2:]), flush=True)
    subprocess.run(cmd, check=True)
