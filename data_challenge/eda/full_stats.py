"""In-depth statistics on the full dataset, from the cache built by build_cache.py. Aggregates only.
Run from the repo root:  uv run --with duckdb python data_challenge/eda/full_stats.py
"""
import time
import duckdb

con = duckdb.connect("data/cache/eda.duckdb", read_only=True)
con.execute("SET memory_limit='4GB'")
con.execute("SET threads=8")
con.execute("SET temp_directory='data/cache/tmp'")
t0 = time.time()

def show(title, sql):
    t = time.time()
    try:
        rel = con.sql(sql)
        cols, rows = rel.columns, rel.fetchall()
        print(f"\n## {title}  [{time.time() - t:.0f}s]")
        for r in rows[:40]:
            print("  " + " | ".join(f"{c}={v:.4f}" if isinstance(v, float) else f"{c}={v}" for c, v in zip(cols, r)))
    except Exception as e:  # keep going: each block is independent
        print(f"\n## {title}  FAILED: {str(e)[:300]}")

show("A1 totals", """SELECT (SELECT count(*) FROM raw) playlists, (SELECT count(*) FROM inter) interactions,
    (SELECT count(*) FROM tdict) distinct_tracks, (SELECT avg((freq=1)::INT) FROM tdict) singleton_tracks,
    (SELECT sum(freq) FILTER (WHERE freq=1) / sum(freq) FROM tdict) singleton_occ,
    (SELECT avg((freq>=5)::INT) FROM tdict) tracks_freq_ge5, (SELECT count(*) FILTER (WHERE freq>=5) FROM tdict) n_freq_ge5,
    (SELECT count(*) FILTER (WHERE freq>=2) FROM tdict) n_freq_ge2, (SELECT count(*) FILTER (WHERE freq>=20) FROM tdict) n_freq_ge20""")
show("A2 coverage of occurrences by top-N tracks", """SELECT
    sum(freq) FILTER (WHERE tid<3000)/sum(freq) top3k, sum(freq) FILTER (WHERE tid<30000)/sum(freq) top30k,
    sum(freq) FILTER (WHERE tid<100000)/sum(freq) top100k, sum(freq) FILTER (WHERE tid<300000)/sum(freq) top300k,
    sum(freq) FILTER (WHERE tid<1000000)/sum(freq) top1m, sum(freq) FILTER (WHERE tid<3000000)/sum(freq) top3m, max(freq) max_freq FROM tdict""")
show("A3 playlist length", """SELECT min(n) mn, quantile_cont(n,0.1) p10, quantile_cont(n,0.25) p25, median(n) med, avg(n) mean,
    quantile_cont(n,0.75) p75, quantile_cont(n,0.9) p90, max(n) mx, avg((n>10)::INT) gt10, avg((n>25)::INT) gt25,
    avg((n<>nb_tracks)::INT) n_ne_nb_tracks FROM raw""")
show("A4 playlist side columns", """SELECT min(nb_distinct_artists) min_art, min(nb_distinct_albums) min_alb, min(nb_tracks) min_nb,
    max(nb_tracks) max_nb, min(nb_favorites) min_fav, median(nb_favorites) med_fav, quantile_cont(nb_favorites,0.9) p90_fav,
    quantile_cont(nb_favorites,0.99) p99_fav, avg((nb_favorites>=10)::INT) fav_ge10 FROM raw""")
show("A5 titles", """WITH t AS (SELECT title, count(*) c FROM raw GROUP BY title)
    SELECT count(*) distinct_titles, sum(c) FILTER (WHERE title IS NULL OR trim(title)='') empty,
    sum(c) FILTER (WHERE c>=2)/sum(c) pl_title_ge2, sum(c) FILTER (WHERE c>=5)/sum(c) pl_title_ge5,
    sum(c) FILTER (WHERE c>=20)/sum(c) pl_title_ge20, sum(c) FILTER (WHERE c>=100)/sum(c) pl_title_ge100, max(c) max_c FROM t""")
show("A6 train controls file", """SELECT count(*) n, min(len(tracks)) mn, max(len(tracks)) mx, count(title) with_title,
    min(nb_favorites) minfav, max(nb_favorites) maxfav
    FROM read_parquet('data/playlists/train/playlists_train-controls-v1.parquet')""")
show("A6b control tracks present in main train / metadata", """WITH c AS (SELECT DISTINCT unnest(tracks) song_id
    FROM read_parquet('data/playlists/train/playlists_train-controls-v1.parquet'))
    SELECT count(*) control_tracks, count(d.song_id) in_train, count(m.song_id) in_meta
    FROM c LEFT JOIN tdict d USING (song_id) LEFT JOIN meta m USING (song_id)""")

show("B1 metadata totals", """SELECT count(*) n, count(DISTINCT song_id) nd, count(DISTINCT artist_id) artists, count(DISTINCT album_id) albums,
    avg(has_cf::INT) has_cf, avg(has_lyrics::INT) has_lyrics, avg((popularity_rank=0)::INT) rank0,
    min(popularity_rank) FILTER (WHERE popularity_rank>0) min_rank, max(popularity_rank) max_rank,
    count(DISTINCT popularity_rank) distinct_ranks FROM meta""")
show("B2 collaborative embedding dims and scale", """SELECT cf_dim, count(*) n, avg((cf_scale=0)::INT) zero_scale, median(cf_scale) med_scale
    FROM meta WHERE has_cf GROUP BY cf_dim ORDER BY n DESC LIMIT 5""")
show("B3 train tracks vs metadata (distinct and occurrence-weighted)", """SELECT avg((m.song_id IS NOT NULL)::INT) in_meta,
    sum(d.freq) FILTER (WHERE m.song_id IS NOT NULL)/sum(d.freq) in_meta_occ, avg(coalesce(m.has_cf,false)::INT) has_cf,
    sum(d.freq) FILTER (WHERE m.has_cf)/sum(d.freq) has_cf_occ, sum(d.freq) FILTER (WHERE m.popularity_rank>0)/sum(d.freq) ranked_occ,
    avg((m.popularity_rank>0)::INT) ranked, sum(d.freq) FILTER (WHERE m.has_lyrics)/sum(d.freq) lyrics_occ
    FROM tdict d LEFT JOIN meta m USING (song_id)""")
show("B4 metadata tracks never seen in train", """SELECT avg((d.song_id IS NULL)::INT) meta_not_in_train,
    count(*) FILTER (WHERE d.song_id IS NULL AND m.has_cf) unseen_with_cf FROM meta m LEFT JOIN tdict d USING (song_id)""")
show("B5 popularity_rank vs train frequency (rank correlation, ranked tracks)", """WITH j AS (SELECT d.freq, m.popularity_rank pr
    FROM tdict d JOIN meta m USING (song_id) WHERE m.popularity_rank>0)
    SELECT count(*) n, corr(pr, ln(freq)) corr_rank_logfreq FROM j""")
show("B5b mean train frequency by popularity_rank bucket", """SELECT CASE WHEN m.popularity_rank=0 THEN 'rank0' ELSE 'r' || lpad(ceil(m.popularity_rank/100000.0)::INT::VARCHAR,2,'0') END bucket,
    count(*) n, avg(d.freq) mean_freq, median(d.freq) med_freq FROM tdict d JOIN meta m USING (song_id) GROUP BY 1 ORDER BY 1""")

show("C1 test seeds vs full train", """SELECT count(*) seed_occ, avg((d.song_id IS NOT NULL)::INT) in_train, median(coalesce(d.freq,0)) med_freq,
    quantile_cont(coalesce(d.freq,0),0.25) p25_freq, avg((coalesce(d.freq,0)>=5)::INT) freq_ge5,
    avg((m.song_id IS NOT NULL)::INT) in_meta, avg(coalesce(m.has_cf,false)::INT) has_cf
    FROM test_seeds s LEFT JOIN tdict d USING (song_id) LEFT JOIN meta m USING (song_id)""")
show("C2 test playlists by share of seeds known in train", """WITH p AS (SELECT s.qid, avg((d.song_id IS NOT NULL)::INT) k
    FROM test_seeds s LEFT JOIN tdict d USING (song_id) GROUP BY s.qid)
    SELECT count(*) n, avg((k=0)::INT) none_known, avg((k<0.5)::INT) under_half, avg((k=1)::INT) all_known FROM p""")
show("C3 test titles vs train titles", """WITH tt AS (SELECT title, count(*) c FROM raw GROUP BY title)
    SELECT t.n_seeds, count(*) n, avg((tt.title IS NOT NULL)::INT) exact_match, median(coalesce(tt.c,0)) med_train_playlists,
    quantile_cont(coalesce(tt.c,0),0.25) p25, avg((coalesce(tt.c,0)>=5)::INT) ge5, avg((coalesce(tt.c,0)>=50)::INT) ge50
    FROM test t LEFT JOIN tt USING (title) WHERE t.title IS NOT NULL AND trim(t.title)<>'' GROUP BY t.n_seeds ORDER BY 1""")
show("C4 test titles equal to an artist / album / song name", """WITH a AS (SELECT DISTINCT artist_name x FROM meta), b AS (SELECT DISTINCT album_title x FROM meta)
    SELECT count(*) n, avg((a.x IS NOT NULL)::INT) is_artist, avg((b.x IS NOT NULL)::INT) is_album
    FROM test t LEFT JOIN a ON a.x=t.title LEFT JOIN b ON b.x=t.title WHERE t.title IS NOT NULL AND trim(t.title)<>''""")

# D: near-duplicate structure. Does the visible prefix of a test playlist exist verbatim as the prefix of a train playlist?
show("D1 exact prefix match test -> train (first-N scenarios)", """WITH tp AS (
        SELECT 10 k, md5(array_to_string(tracks[1:10], ',')) h FROM raw WHERE n>10
        UNION ALL SELECT 5 k, md5(array_to_string(tracks[1:5], ',')) h FROM raw WHERE n>5),
      g AS (SELECT k, h, count(*) c FROM tp GROUP BY k, h)
    SELECT t.n_seeds, count(*) n, avg((g.h IS NOT NULL)::INT) prefix_in_train, avg(coalesce(g.c,0)) mean_matches
    FROM test t LEFT JOIN g ON g.k=t.n_seeds AND g.h=md5(array_to_string(t.tracks, ','))
    WHERE t.n_seeds IN (5,10) GROUP BY t.n_seeds ORDER BY 1""")
show("D2 train-internal: playlists sharing their first-10 prefix with another train playlist", """WITH g AS (
        SELECT md5(array_to_string(tracks[1:10], ',')) h, count(*) c FROM raw WHERE n>10 GROUP BY 1)
    SELECT sum(c) n, sum(c) FILTER (WHERE c>=2)/sum(c) share_dup_prefix, max(c) biggest_group FROM g""")
show("D3 best seed overlap with any single train playlist (test, 10 seeds)", """WITH s AS (SELECT s.qid, d.tid FROM test_seeds s JOIN test t USING (qid) JOIN tdict d USING (song_id)
                 WHERE t.n_seeds=10 AND d.freq<=20000),
      o AS (SELECT s.qid, i.pid, count(*) c FROM s JOIN inter i USING (tid) GROUP BY s.qid, i.pid),
      b AS (SELECT qid, max(c) best FROM o GROUP BY qid)
    SELECT count(*) n_with_any, avg((best>=3)::INT) ge3, avg((best>=5)::INT) ge5, avg((best>=8)::INT) ge8, avg((best=10)::INT) all10, avg(best) mean_best FROM b""")

# E: artist / album structure on a sample of long playlists (first 10 visible, rest hidden)
show("E1 hidden tracks sharing artist/album with the first 10 (sample of playlists with n>=20)", """WITH sp AS (SELECT pid FROM raw WHERE n>=20 USING SAMPLE 40000 ROWS (reservoir, 7)),
      x AS (SELECT i.pid, i.pos, m.artist_id, m.album_id FROM inter i JOIN sp USING (pid) JOIN tdict d USING (tid) JOIN meta m USING (song_id)),
      seen_art AS (SELECT DISTINCT pid, artist_id FROM x WHERE pos<=10),
      seen_alb AS (SELECT DISTINCT pid, album_id FROM x WHERE pos<=10)
    SELECT count(*) hidden, avg((a.artist_id IS NOT NULL)::INT) same_artist_as_seed, avg((b.album_id IS NOT NULL)::INT) same_album_as_seed
    FROM x LEFT JOIN seen_art a ON a.pid=x.pid AND a.artist_id=x.artist_id LEFT JOIN seen_alb b ON b.pid=x.pid AND b.album_id=x.album_id
    WHERE x.pos>10""")
show("E2 adjacency: next track same artist / same album (same sample size)", """WITH sp AS (SELECT pid FROM raw WHERE n>=20 USING SAMPLE 40000 ROWS (reservoir, 7)),
      x AS (SELECT i.pid, i.pos, m.artist_id, m.album_id FROM inter i JOIN sp USING (pid) JOIN tdict d USING (tid) JOIN meta m USING (song_id))
    SELECT count(*) pairs, avg((x.artist_id=y.artist_id)::INT) next_same_artist, avg((x.album_id=y.album_id)::INT) next_same_album
    FROM x JOIN x y ON y.pid=x.pid AND y.pos=x.pos+1""")
show("E3 position of hidden tracks' first co-artist seed: is the LAST seed more predictive than the first?", """WITH sp AS (SELECT pid FROM raw WHERE n>=20 USING SAMPLE 40000 ROWS (reservoir, 7)),
      x AS (SELECT i.pid, i.pos, m.artist_id FROM inter i JOIN sp USING (pid) JOIN tdict d USING (tid) JOIN meta m USING (song_id))
    SELECT s.pos seed_pos, avg((h.artist_id=s.artist_id)::INT) p_next5_same_artist
    FROM x s JOIN x h ON h.pid=s.pid AND h.pos BETWEEN 11 AND 15 WHERE s.pos<=10 GROUP BY s.pos ORDER BY s.pos""")
print(f"\ntotal {time.time() - t0:.0f}s")
