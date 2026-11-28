#!/usr/bin/env bash
# Smoke test of the Modal image and volume: versions, cores, RAM, what is on the volume.
nproc; free -g | head -2
python -c "import numpy, scipy, lightgbm, xgboost, catboost, numba, faiss, pyarrow, duckdb; print('imports ok', numpy.__version__, lightgbm.__version__)"
python -c "import dc.common as c; print(c.ROOT, c.DATA)"
ls /vol; ls /vol/seed2 | wc -l; du -sh /vol/seed2 /vol/feats 2>/dev/null
