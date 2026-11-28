# GPU machine (CPU): how much do we lose on the TEST because its visible tracks unknown in the train are dropped from
# the query (shorter list, another "last track"), while in dev such tracks stay in place (tid known, frequency 0, with
# their artist / album / embedding)? Simulation: dev_drop = dev with its zero-frequency visible tracks removed, same
# pipeline, same model (m_lgb_v8b), compared with dev. The loss measured here is what a consistent test would recover.
set -e
python - <<'EOF'
import numpy as np, pyarrow as pa, pyarrow.parquet as pq
from dc.common import VAL, Base
b = Base("val")
t = pq.read_table(VAL / "dev.parquet")
seeds = t["seeds"].to_pylist()
new = [[s for s in ss if b.freq[s] > 0] for ss in seeds]
n0, n1 = sum(map(len, seeds)), sum(map(len, new))
print(f"dev_drop: {n0 - n1} of {n0} visible tracks dropped ({(n0 - n1) / n0:.3f}); queries touched: {sum(len(a) != len(c) for a, c in zip(seeds, new))}")
t2 = t.set_column(t.column_names.index("seeds"), "seeds", pa.array(new, pa.list_(pa.int32())))
pq.write_table(t2, VAL / "dev_drop.parquet")
h = pq.read_table(VAL / "dev_hidden.parquet")
pq.write_table(h, VAL / "dev_drop_hidden.parquet")
EOF
S=dev_drop
python -m dc.gen_title $S
python -m dc.gen_knn ref $S
python -m dc.gen_knn_next $S
python -m dc.gen_prefix $S
python -m dc.feats $S
python -m dc.feats2 $S
SRC=v2 DST=v3 python -m dc.feats3 $S
SRC=v3 DST=v4 python -m dc.feats3 $S
python -m dc.feats5 $S
python -m dc.feats6 $S
python -m dc.feats8 $S
python -m dc.rerank m_lgb_v8b --ver v8 --predict-only --predict $S
mkdir -p ../data/runs/m8b_drop && cp ../data/runs/m_lgb_v8b/dev_drop.parquet ../data/runs/m8b_drop/dev.parquet
mkdir -p ../data/runs/m8b_keep && cp ../data/runs/m_lgb_v8b/dev.parquet ../data/runs/m8b_keep/dev.parquet
echo "== dev with the unknown visible tracks dropped (as the test is built) vs kept (as dev is built), same model"
python -m dc.harness score m8b_drop --vs m8b_keep --sets dev
