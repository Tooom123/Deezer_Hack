"""Follow-up questions raised by full_stats.py. Run from the repo root."""
import duckdb

con = duckdb.connect("data/cache/eda.duckdb", read_only=True)
con.execute("SET memory_limit='4GB'")
con.execute("SET threads=8")
con.execute("SET temp_directory='data/cache/tmp'")

def show(title, sql):
    try:
        rel = con.sql(sql)
        cols, rows = rel.columns, rel.fetchall()
        print(f"\n## {title}")
        for r in rows[:30]:
            print("  " + " | ".join(f"{c}={v:.4f}" if isinstance(v, float) else f"{c}={v}" for c, v in zip(cols, r)))
    except Exception as e:
        print(f"\n## {title}  FAILED: {str(e)[:300]}")

show("F1 real (128-d) collaborative embedding coverage of train tracks", """SELECT
    avg((m.cf_dim=128)::INT) tracks_with_cf, sum(d.freq) FILTER (WHERE m.cf_dim=128)/sum(d.freq) occ_with_cf
    FROM tdict d LEFT JOIN meta m USING (song_id)""")
show("F2 embedding coverage by train-frequency bucket", """SELECT CASE WHEN d.freq=1 THEN 'a:1' WHEN d.freq<5 THEN 'b:2-4' WHEN d.freq<20 THEN 'c:5-19'
    WHEN d.freq<100 THEN 'd:20-99' ELSE 'e:100+' END bucket, count(*) n, avg((m.cf_dim=128)::INT) with_cf,
    avg(coalesce(m.has_lyrics,false)::INT) with_lyrics FROM tdict d LEFT JOIN meta m USING (song_id) GROUP BY 1 ORDER BY 1""")
show("F3 test seeds: embedding coverage, split by seen/unseen in train", """SELECT (d.song_id IS NOT NULL) in_train, count(*) n,
    avg((m.cf_dim=128)::INT) with_cf, avg((m.song_id IS NOT NULL)::INT) in_meta
    FROM test_seeds s LEFT JOIN tdict d USING (song_id) LEFT JOIN meta m USING (song_id) GROUP BY 1""")
show("F4 degenerate playlists", """SELECT count(*) FILTER (WHERE n=0) empty, count(*) FILTER (WHERE n<5) lt5,
    count(*) FILTER (WHERE n>250) gt250, count(*) FILTER (WHERE n>nb_tracks) n_gt_nb, count(*) FILTER (WHERE n<nb_tracks) n_lt_nb FROM raw""")
show("F5 top titles (generic words only, counts)", """SELECT title, count(*) c FROM raw GROUP BY title ORDER BY c DESC LIMIT 12""")
show("F6 title length in words (train playlists)", """SELECT len(string_split(title,' ')) words, count(*) n FROM raw GROUP BY 1 ORDER BY 1 LIMIT 8""")
show("F7 test titles NOT in train: how many, and share with a train title sharing a token", """WITH tt AS (SELECT DISTINCT title FROM raw),
      miss AS (SELECT DISTINCT t.title FROM test t LEFT JOIN tt USING (title) WHERE t.title IS NOT NULL AND tt.title IS NULL)
    SELECT count(*) missing_distinct_titles, avg(len(string_split(title,' '))) mean_words FROM miss""")
show("F8 title-artist link: test titles equal to an artist name, weighted by that artist's train presence", """WITH a AS (
        SELECT m.artist_name x, sum(d.freq) occ, count(*) tracks FROM meta m JOIN tdict d USING (song_id) GROUP BY 1)
    SELECT count(*) test_titles, avg((a.x IS NOT NULL)::INT) is_artist, avg((coalesce(a.occ,0)>=1000)::INT) artist_with_1000_occ,
    median(a.tracks) med_tracks_of_artist FROM test t LEFT JOIN a ON a.x=t.title WHERE t.title IS NOT NULL""")
show("F9 same-title playlists: do they share tracks? mean pairwise-ish concentration", """WITH tp AS (SELECT r.title, i.tid FROM raw r JOIN inter i USING (pid)),
      tc AS (SELECT title, count(DISTINCT tid) uniq, count(*) occ FROM tp GROUP BY title HAVING count(*)>=2000)
    SELECT count(*) titles, median(uniq::DOUBLE/occ) med_unique_ratio, quantile_cont(uniq::DOUBLE/occ,0.1) p10, quantile_cont(uniq::DOUBLE/occ,0.9) p90 FROM tc""")
show("F10 test first seed = first track of a train playlist (title+1 scenario)", """WITH f AS (SELECT tracks[1] s, count(*) c FROM raw WHERE n>1 GROUP BY 1)
    SELECT count(*) n, avg((f.s IS NOT NULL)::INT) seed_is_some_first_track, median(coalesce(f.c,0)) med_playlists_starting_with_it
    FROM test t LEFT JOIN f ON f.s=t.tracks[1] WHERE t.n_seeds=1""")
show("F11 hidden-count proxy: length of train playlists by title group size", """WITH tt AS (SELECT title, count(*) c FROM raw GROUP BY title)
    SELECT CASE WHEN c<5 THEN 'a:<5' WHEN c<50 THEN 'b:5-49' WHEN c<500 THEN 'c:50-499' ELSE 'd:500+' END grp,
    count(*) playlists, median(r.n) med_len, avg(r.nb_favorites>=10)::DOUBLE fav_ge10 FROM raw r JOIN tt USING (title) GROUP BY 1 ORDER BY 1""")
try:
    print("\n## G audio embeddings (first file)")
    print(con.sql("""SELECT count(*) n, avg((len(audio_embedding)>0)::INT) non_empty, max(len(audio_embedding)) dim,
        median(audio_embedding_scale) med_scale FROM read_parquet('data/embeddings-audio/tracks_audio_embeddings-part-0001.parquet')""").fetchall())
except Exception as e:
    print("  audio not readable yet:", str(e)[:200])
