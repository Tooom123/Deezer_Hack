"""Build an integer-encoded cache of the full training set with DuckDB (out-of-core, RAM-bounded).

Outputs under data/cache/ (git-ignored):
  eda.duckdb                 tables: raw, tdict, inter, meta, test, test_seeds
  tracks_dict.parquet        tid (0 = most frequent), song_id, freq
  interactions.parquet       pid, pos (1-based), tid
  playlists.parquet          pid, playlist_id, title, nb_tracks, nb_distinct_artists, nb_distinct_albums, nb_favorites, n
Run from the repo root:  uv run --with duckdb python data_challenge/eda/build_cache.py
"""
import os
import time
import duckdb

DATA = "data"
CACHE = f"{DATA}/cache"
os.makedirs(f"{CACHE}/tmp", exist_ok=True)
db_path = f"{CACHE}/eda.duckdb"
if os.path.exists(db_path):
    os.remove(db_path)
con = duckdb.connect(db_path)
con.execute("SET memory_limit='4GB'")
con.execute("SET threads=8")
con.execute(f"SET temp_directory='{CACHE}/tmp'")
con.execute("SET preserve_insertion_order=false")

t0 = time.time()
def step(name, sql):
    t = time.time()
    con.execute(sql)
    print(f"{name}: {time.time() - t:.0f}s (total {time.time() - t0:.0f}s)", flush=True)

step("raw", f"""CREATE TABLE raw AS
    SELECT row_number() OVER () - 1 AS pid, playlist_id, title, nb_tracks, nb_distinct_artists,
           nb_distinct_albums, nb_favorites, len(tracks) AS n, tracks
    FROM read_parquet('{DATA}/playlists/train/playlists_train-part-*.parquet')""")
step("inter_s", """CREATE TABLE inter_s AS
    SELECT pid, unnest(tracks) AS song_id, generate_subscripts(tracks, 1) AS pos FROM raw""")
step("tdict", """CREATE TABLE tdict AS
    SELECT song_id, freq, (row_number() OVER (ORDER BY freq DESC, song_id) - 1)::INTEGER AS tid
    FROM (SELECT song_id, count(*) AS freq FROM inter_s GROUP BY song_id)""")
step("inter", """CREATE TABLE inter AS
    SELECT i.pid::INTEGER AS pid, i.pos::SMALLINT AS pos, d.tid FROM inter_s i JOIN tdict d USING (song_id)""")
step("drop", "DROP TABLE inter_s")
step("meta", f"""CREATE TABLE meta AS
    SELECT song_id, album_id, artist_id, popularity_rank,
           collaborative_embedding IS NOT NULL AS has_cf, len(collaborative_embedding) AS cf_dim,
           collaborative_embedding_scale AS cf_scale, lyrics_extract IS NOT NULL AS has_lyrics,
           lower(song_title) AS song_title, lower(album_title) AS album_title, lower(artist_name) AS artist_name
    FROM read_parquet('{DATA}/tracks/tracks_metadata-*.parquet')""")
step("test", f"""CREATE TABLE test AS
    SELECT row_number() OVER () - 1 AS qid, playlist_id, title, len(tracks) AS n_seeds, tracks
    FROM read_parquet('{DATA}/playlists/test-input/playlists_test_input-000000000000.parquet')""")
step("test_seeds", """CREATE TABLE test_seeds AS
    SELECT qid, unnest(tracks) AS song_id, generate_subscripts(tracks, 1) AS pos FROM test""")
step("export tracks_dict", f"COPY (SELECT tid, song_id, freq FROM tdict ORDER BY tid) TO '{CACHE}/tracks_dict.parquet' (FORMAT parquet)")
step("export interactions", f"COPY (SELECT pid, pos, tid FROM inter) TO '{CACHE}/interactions.parquet' (FORMAT parquet)")
step("export playlists", f"""COPY (SELECT pid, playlist_id, title, nb_tracks, nb_distinct_artists, nb_distinct_albums, nb_favorites, n
    FROM raw ORDER BY pid) TO '{CACHE}/playlists.parquet' (FORMAT parquet)""")
print(con.sql("SELECT (SELECT count(*) FROM raw) playlists, (SELECT count(*) FROM inter) interactions, "
              "(SELECT count(*) FROM tdict) tracks, (SELECT count(*) FROM meta) meta_rows").fetchall())
con.close()
print(f"done in {time.time() - t0:.0f}s")
