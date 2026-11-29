"""Version de-duplication of the final top 50 (scout). The same song exists under several track ids (album, single,
remaster, compilation, live); a playlist rarely holds two of them, so a candidate that is another version of a VISIBLE
track, or of a candidate ranked above it, wastes a slot.
Keys per tid (data/sc_dupkey_<kind>.npy, -1 = no key):
  ta : normalised song title + artist id   (lowercase, (...) / [...] / " - ..." suffixes removed, non-alphanumerics dropped)
  ly : lyrics id
Rule: walk the candidates of a query in model order, drop a row whose key equals a visible track's key (mode s) and/or
the key of a row already kept (mode k); keep the first 50. Scored on dev and dev_uniform (candidate rows, keys labels).
  python -m dc.scout_dedup build              -> data/sc_dupkey_ta.npy, data/sc_dupkey_ly.npy
  python -m dc.scout_dedup eval <preds model> [--ver v8]
  python -m dc.scout_dedup apply <preds model> <out> --key ta --mode sk   -> preds/<out>/<set>.npy (dropped rows -> bottom)
"""
import re
import sys

import numpy as np
import pyarrow.parquet as pq

from dc.common import CW, DATA, FEATS, SCEN_NAMES, W, Base, Queries, hm, load_hidden, log, paired_bootstrap

SETS4 = ("dev", "dev_uniform", "holdout", "test")


def norm(t):
    if t is None:
        return None
    t = t.lower()
    t = re.sub(r"\(.*?\)|\[.*?\]", " ", t)
    t = t.split(" - ")[0]
    t = re.sub(r"\W+", "", t)
    return t or None


def build():
    ids = Base("full").song_ids().to_pylist()
    pos = {s: i for i, s in enumerate(ids)}
    n = len(ids)
    ta = np.full(n, -1, np.int64)
    ly = np.full(n, -1, np.int64)
    dta, dly = {}, {}
    for f in sorted((DATA / "tracks").glob("*.parquet")):
        t = pq.read_table(f, columns=["song_id", "artist_id", "song_title", "lyrics_id"]).to_pydict()
        for sid, art, title, lid in zip(t["song_id"], t["artist_id"], t["song_title"], t["lyrics_id"]):
            i = pos.get(sid)
            if i is None:
                continue
            nt = norm(title)
            if nt and art:
                ta[i] = dta.setdefault((nt, art), len(dta))
            if lid and lid != "None":
                ly[i] = dly.setdefault(lid, len(dly))
        log(f"   {f.name}: keys so far ta {len(dta):,} ly {len(dly):,}")
    for name, k in (("ta", ta), ("ly", ly)):
        np.save(DATA / f"sc_dupkey_{name}.npy", k)
        v = k[k >= 0]
        log(f"[dupkey {name}] {len(v):,} tids with a key, {len(v) - len(np.unique(v)):,} tids share a key with another")


def dedup_order(s, x, key, mode, q, ptr, tid):
    """New score: kept rows keep their order on top, dropped rows go below."""
    out = np.empty(len(x), np.float64)
    st = q.seed_tid
    sp = np.r_[0, np.cumsum(q.n_seeds())]
    for i in range(q.n):
        a, b = ptr[i], ptr[i + 1]
        if a == b:
            continue
        o = a + np.argsort(-np.nan_to_num(x[a:b], nan=-1e30), kind="stable")
        ks = key[tid[o]]
        seen = set(key[st[sp[i]:sp[i + 1]]].tolist()) if "s" in mode else set()
        seen.discard(-1)
        rank = np.empty(len(o), np.float64)
        kept, dropped = 0, 0
        for j, kk in enumerate(ks.tolist()):
            if kk != -1 and kk in seen:
                rank[j] = 1e6 + dropped
                dropped += 1
            else:
                rank[j] = kept
                kept += 1
                if "k" in mode and kk != -1:
                    seen.add(kk)
            if kept >= 60 and dropped == 0 and "k" not in mode:
                rank[j + 1:] = np.arange(kept, kept + len(o) - j - 1)
                break
        out[o] = -rank
    return out


def metrics(ptr, qi, label, nh, b):
    o = np.lexsort((-b, qi))
    pos = np.arange(len(o)) - ptr[qi[o]]
    top = pos < 50
    hit = label[o][top]
    nq = len(ptr) - 1
    dcg = np.bincount(qi[o][top], weights=hit * W[pos[top]], minlength=nq)
    found = np.bincount(qi[o][top], weights=hit, minlength=nq)
    return dcg / CW[np.minimum(nh, 50)], found / nh


def evaluate(model, ver="v8"):
    keys = {k: np.load(DATA / f"sc_dupkey_{k}.npy") for k in ("ta", "ly")}
    for s in ("dev", "dev_uniform"):
        k = np.load(FEATS / ver / f"{s}.keys.npz")
        ptr, tid, label = k["ptr"].astype(np.int64), k["tid"], k["label"].astype(np.float64)
        q = Queries(s)
        qi = np.repeat(np.arange(q.n), np.diff(ptr))
        hp, _ = load_hidden(q)
        nh = np.maximum(np.diff(hp), 1)
        x = np.load(DATA / "preds" / model / f"{s}.npy").astype(np.float64)
        base = metrics(ptr, qi, label, nh, np.nan_to_num(x, nan=-1e30))
        log(f"[{s}] {model}: {hm(base[0].mean(), base[1].mean()):.4f} (ndcg {base[0].mean():.4f} recall {base[1].mean():.4f})")
        # diagnostic: label rate of candidates that duplicate a visible track
        st = q.seed_tid
        sp = np.r_[0, np.cumsum(q.n_seeds())]
        for kn, key in keys.items():
            sk = np.full(len(tid), False)
            for i in range(q.n):
                a, b = ptr[i], ptr[i + 1]
                ss = set(key[st[sp[i]:sp[i + 1]]].tolist()) - {-1}
                if ss:
                    sk[a:b] = np.isin(key[tid[a:b]], list(ss))
            log(f"   key {kn}: {sk.mean():.4f} of the rows duplicate a visible track; their label rate "
                f"{label[sk].mean() if sk.any() else 0:.4f} vs {label[~sk].mean():.4f} for the others")
        for kn, key in keys.items():
            for mode in ("s", "k", "sk"):
                b = dedup_order(s, x, key, mode, q, ptr, tid)
                new = metrics(ptr, qi, label, nh, b)
                o, lo, hi, p = paired_bootstrap(base, new, q.scen)
                log(f"   dedup key {kn} mode {mode:2s}: {hm(new[0].mean(), new[1].mean()):.4f} (ndcg {new[0].mean():.4f} "
                    f"recall {new[1].mean():.4f}) delta {o:+.4f} [{lo:+.4f}, {hi:+.4f}] P(>0) {p:.2f}")
    log("SC_DEDUP EVAL DONE")


def apply(model, out, kn, mode, ver="v8"):
    key = np.load(DATA / f"sc_dupkey_{kn}.npy")
    d = DATA / "preds" / out
    d.mkdir(parents=True, exist_ok=True)
    for s in SETS4:
        k = np.load(FEATS / ver / f"{s}.keys.npz")
        q = Queries(s)
        x = np.load(DATA / "preds" / model / f"{s}.npy").astype(np.float64)
        b = dedup_order(s, x, key, mode, q, k["ptr"].astype(np.int64), k["tid"])
        np.save(d / f"{s}.npy", b.astype(np.float32))
        log(f"[{out}] {s} written")
    log("SC_DEDUP APPLY DONE")


if __name__ == "__main__":
    if sys.argv[1] == "build":
        build()
    elif sys.argv[1] == "eval":
        evaluate(sys.argv[2])
    else:
        a = sys.argv
        apply(a[2], a[3], a[a.index("--key") + 1], a[a.index("--mode") + 1])
