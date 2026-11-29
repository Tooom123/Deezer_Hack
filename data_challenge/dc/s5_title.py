"""S5: learned re-ranker for the « titre seul » scenario (title only, no visible track).

Candidates per query (union): top of the exact (normalised) title share, of the tb_v0 back-off score, of the word
share, of the char n-gram neighbour-title vote, plus the 50 most popular tracks. Features: see FEATS. Every statistic
comes from the base of the set (`val` for the validation sets, `full` for test).
Training: rr_train queries with a title replayed as « titre seul » (target = visible + hidden tracks); the genuine
title-only queries of rr_train with qid % 5 == 0 are kept aside for validation.

  python -m dc.s5_title feats <set> ...         -> data/s5/feats/<set>.npz
  python -m dc.s5_title train <model>           -> data/s5/models/<model>.txt (+ own validation)
  python -m dc.s5_title run <model> <run> <set> ...   -> data/runs/<run>/<set>.parquet (title-only queries only)
env: DC_PROCS (12), S5_N4 (scen-4 replays kept, 20000), LGB_THREADS (12)
"""
import multiprocessing as mp
import os
import sys

import numpy as np

from dc.common import DATA, SCEN_ID, Base, Queries, hm, load_hidden, log, mode_of, per_query, write_run
from dc.title_tok import toks

S5 = DATA / "s5"
FEATS = ["p0", "p0_sl", "p0_fav", "a0", "b0", "ln_n0", "lift0", "pw", "pw_max", "pw_min", "p2", "ln_n2", "tb", "ng",
         "ng_sim1", "aw", "ln_freq", "n_words", "rk_p0", "rk_tb", "rk_ng", "cf_cos", "ng_n", "rk_pw", "a0_rel"]
CAP0, CAPW, NGK, NGROWS = 20000, 4000, 30, 200
G = {}


def key_of(t):
    k = " ".join(toks(t or ""))
    return k if k else (t or "").strip().lower()


def setup(mode):
    if G.get("mode") == mode:
        return
    from sklearn.feature_extraction.text import TfidfVectorizer
    base = Base(mode)
    groups, windex = {}, {}
    for r, t in enumerate(base.titles):
        groups.setdefault(key_of(t), []).append(r)
        for w in set(toks(t)):
            windex.setdefault(w, []).append(r)
    keys = list(groups)
    vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4), sublinear_tf=True, dtype=np.float32)
    TM = vec.fit_transform([f" {k} " for k in keys]).tocsr()
    favs = base.favs.astype(np.float64)
    G.update(mode=mode, seq=np.asarray(base.seq), indptr=base.indptr, N=base.n_rows, freq=base.freq.astype(np.float64),
             lens=base.lens.astype(np.float64), favw=np.log1p(np.maximum(favs, 0)) + 1.0,
             groups={k: np.asarray(v, np.int32) for k, v in groups.items()}, keys=keys,
             windex={w: np.asarray(v, np.int32) for w, v in windex.items()}, vec=vec, TM=TM, TMT=TM.T.tocsr(),
             artist=np.load(DATA / "meta" / "artist.npy"), album=np.load(DATA / "meta" / "album.npy"),
             cf=np.load(DATA / "meta" / "cf.npy", mmap_mode="r"), pop=base.pop_order(50), cache0={}, cachew={})
    log(f"[s5] base {mode}: {len(keys):,} title groups, {len(G['windex']):,} words, tfidf {TM.shape}")


def stride(rows, cap):
    return rows[:: len(rows) // cap][:cap] if len(rows) > cap else rows


def gather(rows):
    indptr = G["indptr"]
    a, e = indptr[rows], indptr[rows + 1]
    ln = e - a
    off = np.concatenate([[0], np.cumsum(ln)])
    pos = np.arange(off[-1]) - np.repeat(off[:-1], ln) + np.repeat(a, ln)
    return G["seq"][pos], np.repeat(np.arange(len(rows)), ln)


def ent_share(ent, ri, n):
    """share of the rows containing each entity (artist / album): sorted (ids, share)"""
    k = np.unique(ri.astype(np.int64) * (1 << 31) + ent.astype(np.int64))
    u, c = np.unique(k % (1 << 31), return_counts=True)
    return u, c / n


def stats0(rows):
    rows = stride(rows, CAP0)
    t, ri = gather(rows)
    n = len(rows)
    u, inv, c = np.unique(t, return_inverse=True, return_counts=True)
    wl = 1.0 / np.sqrt(np.maximum(G["lens"][rows], 1))
    wf = G["favw"][rows]
    p_sl = np.bincount(inv, weights=wl[ri], minlength=len(u)) / wl.sum()
    p_f = np.bincount(inv, weights=wf[ri], minlength=len(u)) / wf.sum()
    au, ap = ent_share(G["artist"][t], ri, n)
    bu, bp = ent_share(G["album"][t], ri, n)
    return dict(u=u, p=c / n, psl=p_sl, pf=p_f, au=au, ap=ap, bu=bu, bp=bp)


def statsw(w):
    c = G["cachew"].get(w)
    if c is None:
        rows = stride(G["windex"][w], CAPW)
        t, ri = gather(rows)
        u, cnt = np.unique(t, return_counts=True)
        au, ap = ent_share(G["artist"][t], ri, len(rows))
        c = (u, cnt / len(rows), au, ap)
        G["cachew"][w] = c
    return c


def at(u, p, C):
    """values of the sparse vector (sorted ids u, values p) at ids C (0 when absent)"""
    if len(u) == 0:
        return np.zeros(len(C))
    i = np.clip(np.searchsorted(u, C), 0, len(u) - 1)
    return np.where(u[i] == C, p[i], 0.0)


def topk(u, p, k):
    if len(u) <= k:
        return u
    return u[np.argpartition(-p, k - 1)[:k]]


def rank_of(C, v):
    o = np.lexsort((C, -v))
    r = np.empty(len(C))
    r[o] = np.arange(len(C))
    return np.where(v > 0, r, 5000.0)


def one(title):
    """(candidate tids, features [n, len(FEATS)]) for one title."""
    N, freq = G["N"], G["freq"]
    k = key_of(title)
    rows0 = G["groups"].get(k, np.zeros(0, np.int32))
    n0 = len(rows0)
    if n0:
        s0 = G["cache0"].get(k)
        if s0 is None:
            s0 = stats0(rows0)
            G["cache0"][k] = s0
    else:
        e = np.zeros(0, np.int32)
        s0 = dict(u=e, p=e, psl=e, pf=e, au=e, ap=e, bu=e, bp=e)
    ws = [w for w in dict.fromkeys(toks(title)) if w in G["windex"]]
    # word shares
    W = [statsw(w) for w in ws]
    idf = np.asarray([np.log(N / len(G["windex"][w])) for w in ws]) if ws else np.zeros(0)
    if ws:
        tw = np.unique(np.concatenate([x[0] for x in W]))
        pw_each = np.stack([at(x[0], x[1], tw) for x in W])
        pw = (pw_each * idf[:, None]).sum(0) / idf.sum()
    else:
        tw, pw_each, pw = np.zeros(0, np.int32), np.zeros((0, 0)), np.zeros(0)
    # two-word rows (as tb_v0)
    t2, p2, n2 = np.zeros(0, np.int32), np.zeros(0), 0
    if len(ws) >= 2:
        uu, cc = np.unique(np.concatenate([G["windex"][w] for w in ws]), return_counts=True)
        two = uu[cc >= 2]
        two = two[~np.isin(two, rows0)]
        n2 = len(two)
        if n2 >= 3:
            two = stride(two, CAPW)
            tt, _ = gather(two)
            t2, c2 = np.unique(tt, return_counts=True)
            p2 = c2 / len(two)
    # tb_v0 score over the union of supports
    allt = np.unique(np.concatenate([s0["u"], tw, t2]))
    back = 0.7 * at(t2, p2, allt) + 0.3 * at(tw, pw, allt) if len(t2) else at(tw, pw, allt)
    lam = n0 / (n0 + 5)
    tb = lam * at(s0["u"], s0["p"], allt) + (1 - lam) * back
    # char n-gram neighbour titles (own group excluded)
    qv = G["vec"].transform([f" {k} "])
    sim = (G["TM"] @ qv.T).toarray().ravel()
    own = G["groups"].get(k)
    cand = np.argpartition(-sim, NGK)[:NGK + 1] if len(sim) > NGK + 1 else np.arange(len(sim))
    cand = cand[np.argsort(-sim[cand])]
    cand = [j for j in cand if G["keys"][j] != k and sim[j] >= 0.3][:NGK]
    tng, png, sim1 = np.zeros(0, np.int32), np.zeros(0), (float(sim[cand[0]]) if cand else 0.0)
    if cand:
        rr, ww = [], []
        tot = 0.0
        for j in cand:
            r = stride(G["groups"][G["keys"][j]], NGROWS)
            rr.append(r); ww.append(np.full(len(r), sim[j] ** 2 / len(r)))
            tot += sim[j] ** 2
        rr, ww = np.concatenate(rr), np.concatenate(ww)
        tt, ri = gather(rr)
        tng, inv = np.unique(tt, return_inverse=True)
        png = np.bincount(inv, weights=ww[ri], minlength=len(tng)) / tot
    # candidates
    C = np.unique(np.concatenate([topk(s0["u"], s0["p"], 300), topk(allt, tb, 300), topk(tw, pw, 150),
                                  topk(tng, png, 150), G["pop"]])).astype(np.int32)
    X = np.zeros((len(C), len(FEATS)), np.float32)
    p0 = at(s0["u"], s0["p"], C)
    X[:, 0] = p0
    X[:, 1] = at(s0["u"], s0["psl"], C)
    X[:, 2] = at(s0["u"], s0["pf"], C)
    a0 = at(s0["au"], s0["ap"], G["artist"][C])
    X[:, 3] = a0
    X[:, 4] = at(s0["bu"], s0["bp"], G["album"][C])
    X[:, 5] = np.log1p(n0)
    X[:, 6] = p0 * N / np.maximum(freq[C], 1)
    if ws:
        pe = np.stack([at(x[0], x[1], C) for x in W])
        X[:, 7] = (pe * idf[:, None]).sum(0) / idf.sum()
        X[:, 8] = pe.max(0)
        X[:, 9] = pe.min(0)
        ae = np.stack([at(x[2], x[3], G["artist"][C]) for x in W])
        X[:, 15] = (ae * idf[:, None]).sum(0) / idf.sum()
    X[:, 10] = at(t2, p2, C)
    X[:, 11] = np.log1p(n2)
    tbc = at(allt, tb, C)
    X[:, 12] = tbc
    ngc = at(tng, png, C)
    X[:, 13] = ngc
    X[:, 14] = sim1
    X[:, 16] = np.log1p(freq[C])
    X[:, 17] = len(ws)
    X[:, 18] = rank_of(C, p0)
    X[:, 19] = rank_of(C, tbc)
    X[:, 20] = rank_of(C, ngc)
    # collaborative centroid of the title (top tb tracks weighted by score)
    cf = G["cf"]
    top = topk(allt, tb, 200) if len(allt) else topk(tng, png, 200)
    X[:, 21] = np.nan
    if len(top):
        top = np.sort(top)
        V = cf[top].astype(np.float32)
        w = at(allt, tb, top) if len(allt) else at(tng, png, top)
        cen = (V * w[:, None].astype(np.float32)).sum(0)
        nc = np.linalg.norm(cen)
        if nc > 0:
            VC = cf[C].astype(np.float32)
            nr = np.linalg.norm(VC, axis=1)
            X[:, 21] = np.where(nr > 0, VC @ cen / (np.maximum(nr, 1e-6) * nc), np.nan)
    X[:, 22] = len(cand)
    X[:, 23] = rank_of(C, X[:, 7].astype(np.float64))
    X[:, 24] = p0 / np.maximum(a0, 1e-9)
    return C, X


def work(items):
    out = []
    for i, title in items:
        C, X = one(title)
        out.append((i, C, X))
    return out


def select(q, s):
    if s != "rr_train":
        return np.where(q.scen == SCEN_ID["title_only"])[0]
    titled = np.asarray([t is not None for t in q.titles])
    keep = titled & np.isin(q.scen, [0, 1, 5])
    s4 = np.where(titled & (q.scen == 4))[0]
    rng = np.random.default_rng(5)
    keep[rng.choice(s4, min(len(s4), int(os.environ.get("S5_N4", 20000))), replace=False)] = True
    return np.where(keep)[0]


def build(sets):
    d = S5 / "feats"
    d.mkdir(parents=True, exist_ok=True)
    for mode in ("val", "full"):
        todo = [s for s in sets if mode_of(s) == mode]
        if not todo:
            continue
        G.clear()
        setup(mode)
        for s in todo:
            q = Queries(s)
            idx = select(q, s)
            idx = idx[np.argsort([key_of(q.titles[i]) for i in idx], kind="stable")]
            items = [(int(i), q.titles[i]) for i in idx]
            chunks = [items[j:j + 100] for j in range(0, len(items), 100)]
            with mp.get_context("fork").Pool(int(os.environ.get("DC_PROCS", 12))) as pool:
                parts = [r for p in pool.imap(work, chunks, chunksize=1) for r in p]
            parts.sort(key=lambda r: r[0])
            qi = np.asarray([r[0] for r in parts])
            lens = np.asarray([len(r[1]) for r in parts])
            ptr = np.concatenate([[0], np.cumsum(lens)])
            tid = np.concatenate([r[1] for r in parts])
            X = np.concatenate([r[2] for r in parts])
            y = np.zeros(len(tid), np.int8)
            if s in ("rr_train", "dev", "dev_uniform"):
                hp, ht = load_hidden(q)
                for j, i in enumerate(qi):
                    tgt = np.concatenate([q.seeds(i), ht[hp[i]:hp[i + 1]]])
                    y[ptr[j]:ptr[j + 1]] = np.isin(tid[ptr[j]:ptr[j + 1]], tgt)
                nt = np.asarray([len(q.seeds(i)) + hp[i + 1] - hp[i] for i in qi])
            else:
                nt = np.zeros(len(qi), np.int64)
            np.savez(d / f"{s}.npz", qi=qi, ptr=ptr, tid=tid, X=X, y=y, nt=nt, scen=q.scen[qi])
            msg = f"[s5] {s}: {len(qi):,} queries, {len(tid):,} rows ({len(tid) / max(len(qi), 1):.0f}/query)"
            if y.any():
                found = np.add.reduceat(y.astype(np.int64), ptr[:-1])
                msg += f", ceiling recall {np.mean(np.minimum(found, 50) / np.maximum(nt, 1)):.4f}"
                for f in ("p0", "tb", "pw", "ng"):
                    msg += f" | {f} {evaluate(ptr, tid, X[:, FEATS.index(f)], y, nt)[0]:.4f}"
            log(msg)


def evaluate(ptr, tid, score, y, nt):
    """(hm, ndcg, recall) of ranking each query's candidates by score (ties: smaller tid)."""
    tp, tt, hp, ht = [0], [], [0], []
    for j in range(len(ptr) - 1):
        a, e = ptr[j], ptr[j + 1]
        o = np.lexsort((tid[a:e], -score[a:e]))[:50]
        tt.append(tid[a:e][o]); tp.append(tp[-1] + len(o))
        h = tid[a:e][y[a:e] == 1]
        # hidden targets outside the candidates still count in the denominator: pad with impossible ids
        pad = np.arange(nt[j] - len(h), dtype=np.int32) + (1 << 24) - 1 - nt[j]
        h = np.concatenate([h, pad.astype(np.int32)])
        ht.append(h); hp.append(hp[-1] + len(h))
    nd, rc = per_query(np.asarray(tp), np.concatenate(tt), np.asarray(hp), np.concatenate(ht))
    return hm(nd.mean(), rc.mean()), nd.mean(), rc.mean()


def load(s):
    z = np.load(S5 / "feats" / f"{s}.npz")
    return {k: z[k] for k in z.files}


def sub(D, qmask):
    js = np.where(qmask)[0]
    lens = np.diff(D["ptr"])[js]
    rows = np.concatenate([np.arange(D["ptr"][j], D["ptr"][j + 1]) for j in js])
    return dict(qi=D["qi"][js], ptr=np.concatenate([[0], np.cumsum(lens)]), tid=D["tid"][rows], X=D["X"][rows],
                y=D["y"][rows], nt=D["nt"][js], scen=D["scen"][js])


def train(name):
    import lightgbm as lgb
    D = load("rr_train")
    q = Queries("rr_train")
    qid = q.qid[D["qi"]]
    va = (D["scen"] == 0) & (qid % 5 == 0)
    T, V = sub(D, ~va), sub(D, va)
    # drop training queries without any positive candidate (no signal for lambdarank)
    pos = np.add.reduceat(T["y"].astype(np.int64), T["ptr"][:-1]) > 0
    T = sub(T, pos)
    log(f"[s5] train {len(T['qi']):,} queries {len(T['tid']):,} rows, valid (genuine title-only) {len(V['qi']):,}")
    params = dict(objective="lambdarank", metric="ndcg", eval_at=[50], learning_rate=float(os.environ.get("S5_LR", 0.05)),
                  num_leaves=int(os.environ.get("S5_LEAVES", 63)), min_data_in_leaf=200, feature_fraction=0.8,
                  bagging_fraction=0.8, bagging_freq=1, lambdarank_truncation_level=60, verbose=-1,
                  num_threads=int(os.environ.get("LGB_THREADS", 12)), seed=1)
    dt = lgb.Dataset(T["X"], T["y"], group=np.diff(T["ptr"]), feature_name=FEATS, free_raw_data=False)
    dv = lgb.Dataset(V["X"], V["y"], group=np.diff(V["ptr"]), reference=dt)
    m = lgb.train(params, dt, num_boost_round=int(os.environ.get("S5_ROUNDS", 1500)), valid_sets=[dv],
                  callbacks=[lgb.early_stopping(100, verbose=False), lgb.log_evaluation(100)])
    (S5 / "models").mkdir(parents=True, exist_ok=True)
    m.save_model(str(S5 / "models" / f"{name}.txt"), num_iteration=m.best_iteration)
    log(f"[s5] {name}: best iteration {m.best_iteration}")
    imp = m.feature_importance("gain")
    log("[s5] gain: " + ", ".join(f"{FEATS[i]} {imp[i] / imp.sum():.3f}" for i in np.argsort(-imp)))
    pv = m.predict(V["X"], num_iteration=m.best_iteration)
    log(f"[s5] own valid (rr_train genuine title-only, n={len(V['qi'])}): model {evaluate(V['ptr'], V['tid'], pv, V['y'], V['nt'])}"
        f" | tb {evaluate(V['ptr'], V['tid'], V['X'][:, FEATS.index('tb')], V['y'], V['nt'])}")
    for s in ("dev", "dev_uniform"):
        Dd = load(s)
        pd_ = m.predict(Dd["X"], num_iteration=m.best_iteration)
        log(f"[s5] {s} title-only: model {evaluate(Dd['ptr'], Dd['tid'], pd_, Dd['y'], Dd['nt'])} | "
            f"tb {evaluate(Dd['ptr'], Dd['tid'], Dd['X'][:, FEATS.index('tb')], Dd['y'], Dd['nt'])}")


def make_run(model, run, sets):
    import lightgbm as lgb
    m = lgb.Booster(model_file=str(S5 / "models" / f"{model}.txt"))
    for s in sets:
        D = load(s)
        q = Queries(s)
        p = m.predict(D["X"])
        pop = Base(mode_of(s)).pop_order(100)
        tops = [np.zeros(0, np.int32)] * q.n
        for j, i in enumerate(D["qi"]):
            a, e = D["ptr"][j], D["ptr"][j + 1]
            o = np.lexsort((D["tid"][a:e], -p[a:e]))[:50]
            t = D["tid"][a:e][o]
            if len(t) < 50:
                t = np.concatenate([t, pop[~np.isin(pop, t)]])[:50]
            tops[i] = t
        for i in np.where(q.scen == SCEN_ID["title_only"])[0]:
            if len(tops[i]) == 0:
                tops[i] = pop[:50]
        write_run(run, q, tops)
        log(f"[s5] run {run} {s}: {len(D['qi']):,} title-only queries")


if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "feats":
        build(sys.argv[2:])
    elif cmd == "train":
        train(sys.argv[2])
    elif cmd == "run":
        make_run(sys.argv[2], sys.argv[3], sys.argv[4:])
