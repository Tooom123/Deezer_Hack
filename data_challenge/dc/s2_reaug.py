"""Retrain finished S2 nets with their own arguments and seed plus the list-level augmentation --cdrop (each candidate of a
training list hidden with this probability), as <name><suffix>. Training data unchanged (rr_train only); predictions for
dev, dev_uniform, holdout and test.   python -m dc.s2_reaug <cuda:N> <cdrop> <suffix> <name> [<name> ...]
"""
import json
import subprocess
import sys

from dc.common import MODELS

dev, cdrop, suffix = sys.argv[1], sys.argv[2], sys.argv[3]
for name in sys.argv[4:]:
    a = json.loads((MODELS / f"{name}.json").read_text())["args"]
    cmd = [sys.executable, "-m", "dc.s2_train", name + suffix, "--dev", dev, "--cdrop", cdrop,
           "--predict", "dev", "dev_uniform", "holdout", "test"]
    for k in ("k", "layers", "d", "heads", "drop", "lr", "wd", "bs", "epochs", "evals_per_epoch", "patience", "seed",
              "n_train", "n_valid"):
        cmd += ["--" + k.replace("_", "-"), str(a[k])]
    for f in ("emb", "cross", "ids"):
        if a.get(f):
            cmd.append(f"--{f}")
    for f in ("nnp", "vec", "data"):
        if a.get(f):
            cmd += [f"--{f}", a[f]]
    print(" ".join(cmd[2:]), flush=True)
    subprocess.run(cmd, check=True)
