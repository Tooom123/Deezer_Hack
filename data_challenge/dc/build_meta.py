"""Track metadata as tid-indexed arrays under data/meta/ (tid space of base `full`, identical to the cache).

  artist.npy, album.npy   int32 dense codes, -1 when the track has no metadata
  poprank.npy             int32 popularity_rank (0 when unknown)
  cf.npy                  int8 [n_items, 128] collaborative embedding codes (zeros when absent)
  cf_norm.npy             float32 L2 norm of the codes (0 = no embedding); cosine only needs codes and norms
  uv run python -m dc.build_meta
"""
import duckdb
import numpy as np
import pyarrow.compute as pc

from dc.common import BASE, DATA, log

OUT = DATA / "meta"
OUT.mkdir(exist_ok=True)
SRC = f"read_parquet('{DATA}/tracks/tracks_metadata-*.parquet')"
con = duckdb.connect()
con.execute("SET memory_limit='1500MB'")
con.execute("SET threads=4")
(DATA / "cache" / "tmp").mkdir(parents=True, exist_ok=True)
con.execute(f"SET temp_directory='{DATA}/cache/tmp'")
con.execute("SET preserve_insertion_order=false")
con.execute(f"CREATE VIEW td AS SELECT tid, song_id FROM read_parquet('{BASE}/full/song_ids.parquet')")
n_items = con.execute("SELECT count(*) FROM td").fetchone()[0]

t = con.execute(f"""SELECT d.tid, m.artist_id, m.album_id, m.popularity_rank
                    FROM td d JOIN {SRC} m USING (song_id)""").arrow()
if hasattr(t, "read_all"):
    t = t.read_all()
tid = t["tid"].to_numpy()
log(f"metadata rows joined: {len(tid):,} of {n_items:,} tids ({len(np.unique(tid)):,} distinct)")
for col in ("artist", "album"):
    codes = pc.fill_null(pc.dictionary_encode(t[f"{col}_id"].combine_chunks()).indices, -1).to_numpy().astype(np.int32)
    arr = np.full(n_items, -1, np.int32)
    arr[tid] = codes
    np.save(OUT / f"{col}.npy", arr)
    log(f"{col}: {arr.max() + 1:,} distinct, {(arr < 0).sum():,} tids without")
pr = np.zeros(n_items, np.int32)
pr[tid] = pc.fill_null(t["popularity_rank"], 0).to_numpy().astype(np.int32)
np.save(OUT / "poprank.npy", pr)
del t

cf = np.lib.format.open_memmap(OUT / "cf.npy", mode="w+", dtype=np.int8, shape=(n_items, 128))
norm = np.zeros(n_items, np.float32)
rdr = con.execute(f"""SELECT d.tid, m.collaborative_embedding AS e
                      FROM {SRC} m JOIN td d USING (song_id)
                      WHERE len(m.collaborative_embedding) = 128""").fetch_record_batch(100_000)
done = 0
for batch in rdr:
    tids = batch.column(0).to_numpy()
    e = batch.column(1).flatten().to_numpy(zero_copy_only=False).astype(np.int8).reshape(-1, 128)
    cf[tids] = e
    norm[tids] = np.sqrt((e.astype(np.float32) ** 2).sum(axis=1))
    done += len(tids)
cf.flush()
np.save(OUT / "cf_norm.npy", norm)
log(f"collaborative embeddings: {done:,} tids with a vector ({(norm > 0).mean():.1%} of tids)")
