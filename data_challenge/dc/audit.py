"""Audit of the three things everything else rests on.

  python -m dc.audit emb      collaborative embeddings: signed int8 codes, value = code x scale, empty list = absent;
                              10 nearest neighbours of 5 frequent tracks (same artist / same genre expected)
  python -m dc.audit truth    hidden tracks = the whole rest of the playlist; our metric against the official
                              evaluate.py on 200 dev playlists (run f11)
  python -m dc.audit shift [ver]   mean / NaN share of every feature on rr_train, dev and test; flags the features
                              whose distribution on test (or rr_train) departs from dev
"""
import sys

import numpy as np

from dc.common import DATA, FEATS, Base, Queries, load_hidden, load_run, log, per_query


def emb():
    import duckdb
    m = DATA / "meta"
    cf = np.load(m / "cf.npy", mmap_mode="r")
    norm = np.load(m / "cf_norm.npy")
    scale = np.load(m / "cf_scale.npy")
    sample = np.asarray(cf[:1_000_000])
    log(f"codes: dtype {cf.dtype}, shape {cf.shape}, min {sample.min()}, max {sample.max()} on the first million rows "
        f"(signed int8 expected, range -127..127)")
    has = norm > 0
    log(f"tracks with a vector: {has.mean():.3f}; scale > 0 without codes: {int(((scale > 0) & ~has).sum())}; "
        f"codes without scale: {int((has & (scale <= 0)).sum())}  (both must be 0: an empty list is an absence)")
    tn = scale[has] * norm[has]
    log(f"true norm (codes x scale): min {tn.min():.4f} median {np.median(tn):.4f} max {tn.max():.4f}; "
        f"max |code| per vector is 127 for {np.mean(np.abs(sample[has[:1_000_000]]).max(1) == 127):.3f} of them")
    base = Base("full")
    ids = base.song_ids()
    order = np.argsort(-base.freq, kind="stable")
    cand = [int(t) for t in order[:400] if has[t]]
    picks = [cand[i] for i in (0, 40, 90, 150, 220)]
    Q = np.stack([np.asarray(cf[t], np.float32) / norm[t] for t in picks])
    best = [(np.zeros(0), np.zeros(0, np.int64))] * len(picks)
    for lo in range(0, cf.shape[0], 500_000):
        blk = np.asarray(cf[lo:lo + 500_000], np.float32)
        n = norm[lo:lo + 500_000]
        S = (blk @ Q.T) / np.maximum(n, 1e-9)[:, None]
        S[n <= 0] = -2
        for k in range(len(picks)):
            s = np.concatenate([best[k][0], S[:, k]])
            t = np.concatenate([best[k][1], np.arange(lo, lo + len(n))])
            o = np.argsort(-s)[:11]
            best[k] = (s[o], t[o])
    need = sorted({int(t) for _, ts in best for t in ts} | set(picks))
    sid = [ids[t].as_py() for t in need]
    con = duckdb.connect()
    con.execute("SET memory_limit='1500MB'")
    rows = con.execute(f"""SELECT song_id, song_title, artist_name FROM read_parquet('{DATA}/tracks/tracks_metadata-*.parquet')
                           WHERE song_id IN ({','.join("'" + s + "'" for s in sid)})""").fetchall()
    name = {r[0]: f"{r[2]} — {r[1]}" for r in rows}
    lab = {t: name.get(s, "?") for t, s in zip(need, sid)}
    for k, t0 in enumerate(picks):
        print(f"\n  query: {lab[t0]}  (train frequency {base.freq[t0]:,})")
        for s, t in zip(*best[k]):
            if t != t0:
                print(f"    {s:.3f}  {lab[int(t)]}  (freq {base.freq[int(t)]:,})")


def truth():
    import csv
    import json
    import tempfile
    from pathlib import Path

    import evaluate as ev
    q = Queries("dev")
    hptr, htid = load_hidden(q)
    ptr, tid = load_run("f11", q)
    full = Base("full")
    row_of = {int(p): r for r, p in enumerate(full.pid) if p >= 0}
    idx = np.arange(0, q.n, q.n // 200)[:200]
    bad_set = bad_order = over50 = 0
    tmp = Path(tempfile.mkdtemp())
    with open(tmp / "in.jsonl", "w") as fi, open(tmp / "truth.jsonl", "w") as ft, open(tmp / "pred.csv", "w", newline="") as fp:
        w = csv.writer(fp)
        w.writerow(["playlist_id", "rank", "track_id"])
        for i in idx:
            seeds = q.seeds(i)
            pl = np.asarray(full.row(row_of[int(q.qid[i])]))
            hid = htid[hptr[i]:hptr[i + 1]]
            if set(hid.tolist()) != set(pl.tolist()) - set(seeds.tolist()):
                bad_set += 1
            if q.scen[i] != 5 and not (np.array_equal(pl[:len(seeds)], seeds) and np.array_equal(pl[len(seeds):], hid)):
                bad_order += 1
            over50 += len(hid) > 50
            fi.write(json.dumps({"playlist_id": str(q.qid[i]), "title": q.titles[i], "seed_tracks": [str(t) for t in seeds]}) + "\n")
            ft.write(json.dumps({"playlist_id": str(q.qid[i]), "tracks": [str(t) for t in pl]}) + "\n")
            for r, t in enumerate(tid[ptr[i]:ptr[i + 1]]):
                w.writerow([str(q.qid[i]), r + 1, str(t)])
    seeds_, targets, _ = ev.evaluation_data(ev.local_rows(tmp / "in.jsonl"), ev.local_rows(tmp / "truth.jsonl"))
    _, _, nd_o, rc_o = ev.score_predictions(tmp / "pred.csv", {k: (seeds_[k], targets[k], False) for k in seeds_})
    nd, rc = per_query(ptr, tid, hptr, htid)
    log(f"200 dev playlists (run f11): hidden != playlist minus visible for {bad_set}; visible != first k or hidden != the "
        f"rest in order for {bad_order} (ordered scenarios); {over50} have more than 50 hidden tracks (kept in full)")
    log(f"official evaluate.py on the full playlists: ndcg {nd_o:.8f} recall {rc_o:.8f}")
    log(f"our per_query on dev_hidden:               ndcg {nd[idx].mean():.8f} recall {rc[idx].mean():.8f}")
    log("IDENTICAL" if abs(nd_o - nd[idx].mean()) < 1e-9 and abs(rc_o - rc[idx].mean()) < 1e-9 and not bad_set and not bad_order else "MISMATCH")


def shift(ver="v8"):
    if ver.startswith("v8"):
        from dc.feats8 import FEATURES
    else:
        from dc.feats9 import FEATURES
    st = {}
    for s in ("rr_train", "dev", "test"):
        X = np.load(FEATS / ver / f"{s}.X.npy", mmap_mode="r")
        step = max(1, len(X) // 4_000_000)
        A = np.asarray(X[::step], np.float64) if step == 1 else np.concatenate(
            [np.asarray(X[i:i + 200_000], np.float64) for i in range(0, len(X), 200_000 * step)])
        st[s] = (np.nanmean(A, 0), np.nanstd(A, 0), np.isnan(A).mean(0), len(X))
        log(f"{s}: {len(X):,} rows, {len(A):,} sampled")
    print(f"\n  {'feature':22s} {'mean rr':>10s} {'mean dev':>10s} {'mean test':>10s} {'nan rr':>7s} {'nan dev':>7s} {'nan tst':>7s}  flag")
    flagged = 0
    for j, f in enumerate(FEATURES):
        md, sd, nd_ = st["dev"][0][j], st["dev"][1][j], st["dev"][2][j]
        flags = []
        for s in ("rr_train", "test"):
            z = abs(st[s][0][j] - md) / (sd + 1e-12)
            dn = abs(st[s][2][j] - nd_)
            if z > 0.15 or dn > 0.03:
                flags.append(f"{s}: {z:.2f} sd, NaN {st[s][2][j] - nd_:+.3f}")
        flagged += bool(flags)
        print(f"  {f:22s} {st['rr_train'][0][j]:10.4g} {md:10.4g} {st['test'][0][j]:10.4g} {st['rr_train'][2][j]:7.3f} {nd_:7.3f} "
              f"{st['test'][2][j]:7.3f}  {'  <-- ' + '; '.join(flags) if flags else ''}")
    log(f"{flagged} of {len(FEATURES)} features flagged (mean off by more than 0.15 dev standard deviation, or NaN share off by more than 0.03)")


if __name__ == "__main__":
    {"emb": emb, "truth": truth, "shift": shift}[sys.argv[1]](*sys.argv[2:])
