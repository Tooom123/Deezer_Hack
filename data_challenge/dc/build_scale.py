"""Per-track quantisation scale of the collaborative embedding, tid-indexed: data/meta/cf_scale.npy (float32, 0 = no vector).

The embeddings are stored as int8 codes with one scale per track (scale = max |x| / 127), so codes alone lose the
amplitude of the vector. True vector = codes * scale; true L2 norm = cf_norm * cf_scale.
  uv run python -m dc.build_scale
"""
import duckdb
import numpy as np

from dc.common import BASE, DATA, log

OUT = DATA / "meta"
SRC = f"read_parquet('{DATA}/tracks/tracks_metadata-*.parquet')"
con = duckdb.connect()
con.execute("SET memory_limit='1500MB'")
con.execute("SET threads=4")
con.execute(f"CREATE VIEW td AS SELECT tid, song_id FROM read_parquet('{BASE}/full/song_ids.parquet')")
n_items = con.sql("SELECT count(*) FROM td").fetchall()[0][0]
t = con.sql(f"""SELECT d.tid, m.collaborative_embedding_scale AS s
                FROM {SRC} m JOIN td d USING (song_id)
                WHERE len(m.collaborative_embedding) = 128""").to_arrow_table()
scale = np.zeros(n_items, np.float32)
scale[t["tid"].to_numpy()] = np.nan_to_num(t["s"].to_numpy(zero_copy_only=False).astype(np.float32))
np.save(OUT / "cf_scale.npy", scale)
norm = np.load(OUT / "cf_norm.npy")
tn = (scale * norm)[norm > 0]
freq = np.load(BASE / "full" / "freq.npy")[: n_items]
ok = (norm > 0) & (freq > 0)
log(f"scale: {int((scale > 0).sum()):,} tids; true norm percentiles 1/25/50/75/99: "
    f"{np.percentile(tn, [1, 25, 50, 75, 99]).round(3).tolist()}; code norm percentiles: "
    f"{np.percentile(norm[norm > 0], [1, 50, 99]).round(1).tolist()}")
log(f"correlation of log true norm with log train frequency: {np.corrcoef(np.log(scale[ok] * norm[ok] + 1e-9), np.log(freq[ok]))[0, 1]:.3f}")
