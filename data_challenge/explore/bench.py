"""Fast bench: LightGBM `binary` on the existing v8 features, trained on 2,000 rr_train queries (bench_a) and tested
on 2,000 other ones (bench_b). A feature / weighting is judged on the paired score gap with the baseline.

  bash explore/run.sh explore.bench            # draws the query sets once, runs and caches the baseline
Other scripts:  from explore.bench import Bench;  b = Bench();  b.run("name", extra={"feat": rows_array}, weight=...)
Rows = the candidate rows of bench_a then bench_b, in the order of data/feats/v8/rr_train.keys.npz.
"""
import json

import lightgbm as lgb
import numpy as np

from dc.common import FEATS, KEY, SCEN_NAMES, Queries, hm, load_hidden, log, paired_bootstrap, per_query
from dc.feats8 import FEATURES
from explore.xc import ON_MODAL, QDIR, SEED, THREADS, X, stratified, subset

import os

VER = "v8"
B9 = bool(os.environ.get("BENCH9"))                      # up-to-date bench on the orchestrator's v9p first pass (Modal)
P1 = "/vol/out/aws/p1/lr/rr_train.npy"
OUT = X / ("bench9" if B9 else "bench")
OUT.mkdir(parents=True, exist_ok=True)
PARAMS = dict(objective="binary", learning_rate=0.08, num_leaves=63, min_data_in_leaf=100, feature_fraction=0.8,
              bagging_fraction=0.8, bagging_freq=1, lambda_l2=10.0, num_threads=THREADS, verbose=-1, seed=2026)
if ON_MODAL:
    PARAMS.update(num_leaves=127, min_data_in_leaf=200)
if B9:                                                   # same family as the orchestrator's best model
    PARAMS.update(objective="lambdarank", lambdarank_truncation_level=120)
ROUNDS = 400 if ON_MODAL else 300


def draw():
    QDIR.mkdir(parents=True, exist_ok=True)
    if (QDIR / "bench_a.npy").exists():
        return
    q = Queries("rr_train")
    k = np.load(FEATS / VER / "rr_train.keys.npz")
    assert (k["qid"] == q.qid).all()
    if ON_MODAL:                                               # big bench: 20,000 train / 10,000 test queries
        allq = stratified(q, 30000, [SEED, 303])
        np.save(QDIR / "bench_a.npy", np.sort(allq[:20000]))
        np.save(QDIR / "bench_b.npy", np.sort(allq[20000:]))
        return
    allq = stratified(q, 8000, [SEED, 202])
    for i, name in enumerate(("bench_a", "bench_b", "explore_c", "explore_d")):
        np.save(QDIR / f"{name}.npy", np.sort(allq[i::4]))     # 4 disjoint sets of 2,000 with (nearly) the test mix


class Bench:
    def __init__(self, load_x=True):
        draw()
        k = np.load(FEATS / VER / "rr_train.keys.npz")
        self.qa, self.qb = np.load(QDIR / "bench_a.npy"), np.load(QDIR / "bench_b.npy")
        qall = Queries("rr_train")
        ia, ib = qall.index_of(self.qa), qall.index_of(self.qb)
        ptr = k["ptr"]
        self.sel = np.concatenate([ia, ib])                     # query positions in rr_train, a then b
        cnt = np.diff(ptr)[self.sel]
        self.ptr = np.concatenate([[0], np.cumsum(cnt)])
        self.rows = np.concatenate([np.arange(ptr[i], ptr[i + 1]) for i in self.sel])
        self.tid = k["tid"][self.rows]
        self.label = k["label"][self.rows]
        self.qi = np.repeat(np.arange(len(self.sel)), cnt)       # 0..3999
        self.na = len(ia)
        self.n_tr = int(self.ptr[self.na])
        self.q = subset(qall, np.concatenate([self.qa, self.qb]))
        self.hptr, self.htid = load_hidden(self.q)
        self.nh = np.diff(self.hptr)
        self.X = None
        if load_x:
            Xm = np.load(FEATS / VER / "rr_train.X.npy", mmap_mode="r")
            self.X = np.concatenate([np.asarray(Xm[ptr[i]:ptr[i + 1]]) for i in self.sel])
            del Xm
        self.names = list(FEATURES)
        if B9 and load_x:
            self._v9p()

    def _v9p(self):
        """Up-to-date bench: v9p columns (neural scorer, EASE, px block) + the orchestrator's out-of-fold first pass
        (lambdarank v9p, /vol/out/aws/p1/lr) turned into the second-pass list features."""
        from dc.common import DATA
        from explore.stack3 import coherence
        from explore.stfeats import list_feats, rank_in_query, rank_to_prob
        cols, names = [], []
        for n in ("nnp1", "ease_l3000", "ease_l300"):
            s = np.load(DATA / "nn" / n / "rr_train.npy", mmap_mode="r")[self.rows].astype(np.float64)
            v = np.nan_to_num(s, nan=-1e30)
            r = rank_in_query(v, self.qi, self.ptr).astype(np.float32)
            best = np.full(len(self.sel), -1e30)
            np.maximum.at(best, self.qi, v)
            r[np.isnan(s)] = np.nan
            cols += [s, r, best[self.qi] - s]; names += [f"{n}_score", f"{n}_rank", f"{n}_gap"]
        px = np.load(DATA / "extra" / "px" / "rr_train.npy", mmap_mode="r")[self.rows]
        PX = ["pc_max", "pc_mean", "pc_n2", "pc_max3", "pc_mean3", "pc_n2_3", "tt_cnt", "tt_share", "tt_n"]   # dc.pairx.NEW
        assert px.shape[1] == len(PX)
        s1 = np.load(P1, mmap_mode="r")[self.rows].astype(np.float64)
        rank = rank_in_query(s1, self.qi, self.ptr)
        p1 = rank_to_prob(rank, self.label, np.arange(self.n_tr))
        md = DATA / "meta"
        work = np.load(X / "meta" / "work.npy")
        st = list_feats(self.qi, self.ptr, self.tid, p1, rank, np.load(md / "artist.npy"), np.load(md / "album.npy"), work)
        mean = np.bincount(self.qi, weights=s1) / np.maximum(np.bincount(self.qi), 1)
        var = np.bincount(self.qi, weights=(s1 - mean[self.qi]) ** 2) / np.maximum(np.bincount(self.qi), 1)
        st["st_z"] = (s1 - mean[self.qi]) / np.sqrt(var[self.qi] + 1e-12)
        st.update(coherence(self.ptr, self.tid, p1, np.load(md / "cf.npy"), np.load(md / "cf_norm.npy")))
        self.p1, self.rank1 = p1, rank
        self.X = np.concatenate([self.X, np.stack(cols, 1).astype(np.float32), np.asarray(px, np.float32),
                                 np.stack([np.asarray(v, np.float32) for v in st.values()], 1)], axis=1)
        self.names += names + list(PX) + list(st)
        log(f"bench9: {self.X.shape[1]} base columns (v9p + first pass + list features)")

    # ---- evaluation of a score vector over the bench_b rows
    def evaluate(self, pred_b):
        qi = self.qi[self.n_tr:] - self.na
        tid = self.tid[self.n_tr:]
        o = np.lexsort((tid, -pred_b, qi))
        nb = len(self.sel) - self.na
        ptr = self.ptr[self.na:] - self.n_tr
        hp = self.hptr[self.na:] - self.hptr[self.na]
        ht = self.htid[self.hptr[self.na]:]
        return per_query(ptr, tid[o], hp, ht)

    def run(self, name, extra=None, weight=None, drop=(), params=None, rounds=ROUNDS, vs="base", save_pred=False):
        cols = [i for i, f in enumerate(self.names) if f not in drop]
        names = [self.names[i] for i in cols]
        Xs = self.X if len(cols) == len(self.names) else self.X[:, cols]
        if extra:
            Xs = np.concatenate([Xs] + [np.asarray(v, np.float32).reshape(len(self.tid), -1) for v in extra.values()], axis=1)
            for k, v in extra.items():
                w = np.asarray(v).reshape(len(self.tid), -1).shape[1]
                names += [k] if w == 1 else [f"{k}_{j}" for j in range(w)]
        p = dict(PARAMS)
        p.update(params or {})
        dtr = lgb.Dataset(Xs[:self.n_tr], self.label[:self.n_tr], weight=None if weight is None else weight[:self.n_tr],
                          feature_name=names, group=np.diff(self.ptr[:self.na + 1]) if p["objective"] != "binary" else None)
        m = lgb.train(p, dtr, rounds)
        pred = m.predict(Xs[self.n_tr:], num_threads=THREADS)
        if save_pred:
            np.save(OUT / f"{name}.pred.npy", pred.astype(np.float32))
        nd, rc = self.evaluate(pred)
        np.savez(OUT / f"{name}.npz", ndcg=nd, recall=rc)
        scen = self.q.scen[self.na:]
        res = {"name": name, "score": hm(nd.mean(), rc.mean()), "ndcg": float(nd.mean()), "recall": float(rc.mean())}
        line = f"[bench] {name}: score {res['score']:.4f} (ndcg {nd.mean():.4f}, recall {rc.mean():.4f})"
        if vs and (OUT / f"{vs}.npz").exists() and vs != name:
            b = np.load(OUT / f"{vs}.npz")
            obs, lo, hi, pp = paired_bootstrap((b["ndcg"], b["recall"]), (nd, rc), scen)
            res.update(delta=obs, lo=lo, hi=hi)
            line += f" | Δ vs {vs} = {obs:+.4f} [{lo:+.4f}, {hi:+.4f}]"
            per = []
            for i, n in enumerate(SCEN_NAMES[:6]):
                mm = scen == i
                per.append(f"{n} {hm(nd[mm].mean(), rc[mm].mean()) - hm(b['ndcg'][mm].mean(), b['recall'][mm].mean()):+.4f}")
            line += " | " + ", ".join(per)
        log(line)
        if extra:
            imp = sorted(zip(m.feature_importance("gain"), names), reverse=True)
            tot = sum(g for g, _ in imp)
            new = [n for n in names if n not in self.names]
            log("   gain of new features: " + ", ".join(f"{n} {g / tot:.1%} (#{r + 1})" for r, (g, n) in enumerate(imp) if n in new))
        (OUT / f"result_{name}.json").write_text(json.dumps(res))      # one file per run: safe with parallel containers
        return res, pred


if __name__ == "__main__":
    b = Bench()
    log(f"bench: {b.na} train queries ({b.n_tr:,} rows, {b.label[:b.n_tr].mean():.4f} positives), {len(b.sel) - b.na} test queries")
    if B9:
        nd, rc = b.evaluate(-b.rank1[b.n_tr:].astype(np.float64))
        log(f"[bench9] the orchestrator's v9p first pass on bench_b: score {hm(nd.mean(), rc.mean()):.4f} (ndcg {nd.mean():.4f}, recall {rc.mean():.4f})")
        np.savez(OUT / "p1.npz", ndcg=nd, recall=rc)
    b.run("base", vs="p1" if B9 else None, save_pred=True)
    b.run("base_seed2", params={"seed": 7})          # noise floor of the bench: same model, another seed
    if B9:
        b.run("v9p_no_second_pass", drop=[n for n in b.names if n.startswith("st_")])
