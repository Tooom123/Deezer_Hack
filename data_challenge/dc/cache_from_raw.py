"""Rebuild data/cache from the raw training files so that it is IDENTICAL to the laptop cache.

The laptop cache numbers playlists by an arbitrary row order (pid), so pid comes from the laptop's
cache/playlists.parquet (pid <-> playlist_id); tids are deterministic (frequency desc, then song_id).
Needs: data/playlists/train/*.parquet, data/cache/playlists.parquet.  Writes tracks_dict.parquet, interactions.parquet.
  python -m dc.cache_from_raw
"""
import duckdb

from dc.common import CACHE, DATA, log

con = duckdb.connect()
con.execute("SET memory_limit='48GB'")
con.execute("SET preserve_insertion_order=false")
con.execute(f"""CREATE TABLE inter_s AS
    SELECT p.pid, unnest(r.tracks) AS song_id, generate_subscripts(r.tracks, 1) AS pos
    FROM read_parquet('{DATA}/playlists/train/playlists_train-part-*.parquet') r
    JOIN read_parquet('{CACHE}/playlists.parquet') p USING (playlist_id)""")
con.execute("""CREATE TABLE tdict AS
    SELECT song_id, freq, (row_number() OVER (ORDER BY freq DESC, song_id) - 1)::INTEGER AS tid
    FROM (SELECT song_id, count(*) AS freq FROM inter_s GROUP BY song_id)""")
con.execute(f"COPY (SELECT tid, song_id, freq FROM tdict ORDER BY tid) TO '{CACHE}/tracks_dict.parquet' (FORMAT parquet)")
con.execute(f"""COPY (SELECT i.pid::INTEGER AS pid, i.pos::SMALLINT AS pos, d.tid FROM inter_s i JOIN tdict d USING (song_id))
                TO '{CACHE}/interactions.parquet' (FORMAT parquet)""")
n = con.sql("SELECT (SELECT count(*) FROM inter_s), (SELECT count(*) FROM tdict), (SELECT count(DISTINCT pid) FROM inter_s)").fetchall()[0]
log(f"cache rebuilt: {n[0]:,} interactions, {n[1]:,} tracks, {n[2]:,} playlists")
assert n[0] == 66_935_312 and n[1] == 8_306_919, "does not match the laptop cache"
