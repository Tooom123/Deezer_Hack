"""S2 (listwise neural re-ranker), step 2: train a transformer over the top-K candidates of the first pass and write
per-row predictions (data/preds/<name>/<set>.npy, one float per v8 row, as dc.ens expects).

Each query = K candidate tokens (normalised v9p features + first-pass z-score and rank [dc.s2_prep], optionally the
collaborative embedding meta/cf.npy and explicit cosines to the visible tracks) + a memory of the visible tracks
(cf embedding + position from the end) and a scenario token. Blocks: self-attention over the candidates, cross-attention
to the memory, feed-forward. One score per candidate, listwise softmax loss over the positives.
Rows beyond the top K keep the first-pass order below every top-K row.

  python -m dc.s2_train <name> [--n-train 97000] [--emb] [--cross] [--layers 3] [--d 192] [--epochs 8] [--predict dev ...]
Early stopping on the last 3,000 queries of rr_train (never on dev).
"""
import argparse
import json
import math
import time

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as Fn

from dc.common import DATA, MODELS, W, CW, Queries, load_hidden, log
from dc import s2_prep

NSEED = s2_prep.NSEED


S2DATA = {}


def s2dir(K):
    return DATA / "s2" / (S2DATA.get("name") or f"k{K}")


def load_set(s, K, dev, n=None, start=0):
    d = s2dir(K)
    sl = slice(start, None if n is None else start + n)
    X = torch.from_numpy(np.ascontiguousarray(np.load(d / f"{s}.X.npy", mmap_mode="r")[sl])).to(dev)
    tid = torch.from_numpy(np.load(d / f"{s}.tid.npy")[sl]).to(dev)
    lab = torch.from_numpy(np.load(d / f"{s}.label.npy")[sl].astype(np.float32)).to(dev)
    seeds = torch.from_numpy(np.load(d / f"{s}.seeds.npy")[sl]).to(dev)
    scen = torch.from_numpy(np.load(d / f"{s}.scen.npy")[sl].astype(np.int64)).to(dev)
    return dict(X=X, tid=tid, lab=lab, seeds=seeds, scen=scen)


class CF:
    """Unit-norm collaborative embeddings on the GPU (zero row = absent)."""

    def __init__(self, dev):
        md = DATA / "meta"
        self.codes = torch.from_numpy(np.load(md / "cf.npy")).to(dev)            # int8 [n, 128]
        self.norm = torch.from_numpy(np.load(md / "cf_norm.npy").astype(np.float32)).to(dev)

    def __call__(self, t):
        ok = t >= 0
        tt = t.clamp_min(0)
        v = self.codes[tt].float()
        nrm = self.norm[tt]
        has = ok & (nrm > 0)
        v = v / nrm.clamp_min(1e-6)[..., None]
        return v * has[..., None].float(), has.float()


class NNP:
    """Unit-norm item embeddings of the nn_prefix scorer (data/models/nn_<name>.pt, trained on base `val` only):
    tid -> vocabulary id as in dc.nn_prefix.build_vocab (freq >= minf in Base('val'), first id 2), zero = absent."""

    def __init__(self, dev, name="nnp1", minf=3, first=2):
        from dc.common import Base
        sd = torch.load(MODELS / f"nn_{name}.pt", map_location="cpu")
        E = torch.nan_to_num(sd["emb.weight"].float(), nan=0.0, posinf=0.0, neginf=0.0)
        log(f"[nnp {name}] {E.shape[0]:,} x {E.shape[1]} item embeddings, mean norm {E.norm(dim=1).mean():.3f}")
        freq = Base("val").freq
        keep = freq >= minf
        assert E.shape[0] == first + int(keep.sum()), f"nnp vocabulary {E.shape[0]} != {first + int(keep.sum())}"
        vmap = np.zeros(len(freq), np.int64)
        vmap[keep] = np.arange(first, first + int(keep.sum()))
        E = E / E.norm(dim=1, keepdim=True).clamp_min(1e-6)
        E[:first] = 0
        self.E = E.half().to(dev)
        self.vmap = torch.from_numpy(vmap).to(dev)
        self.dim = E.shape[1]

    def __call__(self, t):
        ok = t >= 0
        v = self.vmap[t.clamp_min(0)] * ok
        has = (v > 0).float()
        return self.E[v].float(), has


class VecTable:
    """Precomputed unit item vectors (data/s2/vec_<name>.npy, float16 [n_tids, D], dc.s2_vec), same interface as NNP."""

    def __init__(self, dev, name):
        E = torch.from_numpy(np.load(DATA / "s2" / f"vec_{name}.npy")).to(dev)
        for a in range(0, len(E), 1_000_000):                    # unit norm (zero rows stay zero)
            blk = torch.nan_to_num(E[a:a + 1_000_000].float())
            E[a:a + 1_000_000] = (blk / blk.norm(dim=1, keepdim=True).clamp_min(1e-6)).half()
        self.E = E
        self.dim = self.E.shape[1]

    def __call__(self, t):
        ok = t >= 0
        return self.E[t.clamp_min(0)].float() * ok[..., None], ok.float()


class Ids:
    """Artist and album codes of a tid on the GPU, hashed into HB buckets (bucket 0 = unknown / padding)."""
    HB = 1 << 20

    def __init__(self, dev):
        md = DATA / "meta"
        self.t = {}
        for n in ("artist", "album"):
            c = torch.from_numpy(np.load(md / f"{n}.npy").astype(np.int64)).to(dev)
            self.t[n] = torch.where(c >= 0, 1 + (c * 2654435761) % (self.HB - 1), torch.zeros_like(c))

    def __call__(self, t, n):
        return torch.where(t >= 0, self.t[n][t.clamp_min(0)], torch.zeros_like(t, dtype=torch.int64))


class Block(nn.Module):
    def __init__(self, d, h, drop, cross):
        super().__init__()
        self.l1 = nn.LayerNorm(d); self.sa = nn.MultiheadAttention(d, h, dropout=drop, batch_first=True)
        self.cross = cross
        if cross:
            self.l2 = nn.LayerNorm(d); self.ca = nn.MultiheadAttention(d, h, dropout=drop, batch_first=True)
        self.l3 = nn.LayerNorm(d)
        self.ff = nn.Sequential(nn.Linear(d, 4 * d), nn.GELU(), nn.Dropout(drop), nn.Linear(4 * d, d))
        self.dr = nn.Dropout(drop)

    def forward(self, x, xpad, mem, mpad):
        h = self.l1(x)
        x = x + self.dr(self.sa(h, h, h, key_padding_mask=xpad, need_weights=False)[0])
        if self.cross:
            h = self.l2(x)
            x = x + self.dr(self.ca(h, mem, mem, key_padding_mask=mpad, need_weights=False)[0])
        return x + self.dr(self.ff(self.l3(x)))


class Net(nn.Module):
    def __init__(self, F, K, d=192, h=6, layers=3, drop=0.1, emb=False, cross=False, ids=False, nnp=0):
        super().__init__()
        self.emb, self.cross, self.ids, self.nnp = emb, cross, ids, nnp
        if nnp:
            self.nn_c = nn.Linear(nnp + 1, d)
            self.nn_s = nn.Linear(nnp + 1, d)
        if ids:
            self.art = nn.Embedding(Ids.HB, d, padding_idx=0)
            self.alb = nn.Embedding(Ids.HB, d, padding_idx=0)
            nn.init.normal_(self.art.weight, std=0.02); nn.init.normal_(self.alb.weight, std=0.02)
            with torch.no_grad():
                self.art.weight[0].zero_(); self.alb.weight[0].zero_()
        fin = F + (4 if emb else 0) + (4 if nnp else 0)
        self.inp = nn.Sequential(nn.Linear(fin, 2 * d), nn.GELU(), nn.Linear(2 * d, d))
        self.pos = nn.Embedding(K, d)
        self.scen = nn.Embedding(8, d)
        if emb:
            self.cf_c = nn.Linear(129, d)
        if cross:
            self.cf_s = nn.Linear(129, d)
            self.spos = nn.Embedding(NSEED, d)
            self.mscen = nn.Embedding(8, d)
        self.blocks = nn.ModuleList([Block(d, h, drop, cross) for _ in range(layers)])
        self.out = nn.Sequential(nn.LayerNorm(d), nn.Linear(d, 1))

    def forward(self, b, cf, ids=None):
        ids = ids if ids is not None else getattr(self, "_ids", None)
        X = b["X"].float()
        B, K, _ = X.shape
        pad = b["tid"] < 0
        feats = [X]
        if self.emb or self.cross:
            vs, hs = cf(b["seeds"])                                    # [B, S, 128]
        if self.emb:
            vc, hc = cf(b["tid"])                                      # [B, K, 128]
            cos = torch.einsum("bkd,bsd->bks", vc, vs)                # 0 where either is absent
            ns = hs.sum(1).clamp_min(1)[:, None]
            valid = (hc[:, :, None] * hs[:, None, :]) > 0
            mx = cos.masked_fill(~valid, -1).amax(2)
            feats += [mx[..., None], (cos.sum(2) / ns)[..., None], cos[:, :, -1:], hc[..., None]]
        if self.nnp:
            P = self._nnp
            nc, hnc = P(b["tid"]); nsd, hns = P(b["seeds"])
            cos2 = torch.einsum("bkd,bsd->bks", nc, nsd)
            valid2 = (hnc[:, :, None] * hns[:, None, :]) > 0
            feats += [cos2.masked_fill(~valid2, -1).amax(2)[..., None], (cos2.sum(2) / hns.sum(1).clamp_min(1)[:, None])[..., None],
                      cos2[:, :, -1:], hnc[..., None]]
        x = self.inp(torch.cat(feats, -1)) + self.pos.weight[None, :K] + self.scen(b["scen"])[:, None]
        if self.nnp:
            x = x + self.nn_c(torch.cat([nc, hnc[..., None]], -1))
        if self.emb:
            x = x + self.cf_c(torch.cat([vc, hc[..., None]], -1))
        if self.ids:
            x = x + self.art(ids(b["tid"], "artist")) + self.alb(ids(b["tid"], "album"))
        mem = mpad = None
        if self.cross:
            S = b["seeds"].shape[1]
            m = self.cf_s(torch.cat([vs, hs[..., None]], -1)) + self.spos.weight[None, :S]
            if self.ids:
                m = m + self.art(ids(b["seeds"], "artist")) + self.alb(ids(b["seeds"], "album"))
            if self.nnp:
                m = m + self.nn_s(torch.cat([nsd, hns[..., None]], -1))
            mem = torch.cat([self.mscen(b["scen"])[:, None], m], 1)
            mpad = torch.cat([torch.zeros((B, 1), dtype=torch.bool, device=X.device), b["seeds"] < 0], 1)
        for blk in self.blocks:
            x = blk(x, pad, mem, mpad)
        return self.out(x).squeeze(-1).masked_fill(pad, -1e4)


def listwise_loss(s, y):
    npos = y.sum(1)
    m = npos > 0
    logp = Fn.log_softmax(s[m].float(), 1)
    return -((logp * y[m]).sum(1) / npos[m]).mean()


def batches(D, idx, bs):
    for a in range(0, len(idx), bs):
        i = idx[a:a + bs]
        yield {k: v[i] for k, v in D.items()}


TTA = [0, 0.5]                                                     # passes and hiding probability at prediction (--tta, --tta-p)


@torch.no_grad()
def predict(net, D, cf, bs=256):
    net.eval()
    out = []
    n = len(D["scen"])
    idx = torch.arange(n, device=D["scen"].device)
    for b in batches(D, idx, bs):
        with torch.autocast("cuda", dtype=torch.bfloat16):
            full = net(b, cf).float()
        if TTA[0] > 0:
            # test-time augmentation matching --cdrop: average, over TTA[0] passes with random candidates hidden, the
            # scores centred on the visible candidates of the pass; the full pass counts once
            real = b["tid"] >= 0
            ctr = lambda s, m: s - (s.masked_fill(~m, 0).sum(1, keepdim=True) / m.sum(1, keepdim=True).clamp_min(1))
            acc, cnt = ctr(full, real).masked_fill(~real, 0), real.float()
            for _ in range(TTA[0]):
                dm = (torch.rand(b["tid"].shape, device=b["tid"].device) < TTA[1]) & real
                b2 = dict(b); b2["tid"] = b["tid"].masked_fill(dm, -1)
                with torch.autocast("cuda", dtype=torch.bfloat16):
                    s = net(b2, cf).float()
                keep = real & ~dm
                acc += ctr(s, keep).masked_fill(~keep, 0); cnt += keep.float()
            full = (acc / cnt.clamp_min(1)).masked_fill(~real, -1e4)
        out.append(full)
    net.train()
    return torch.cat(out)


def metric_topk(scores, lab, nh):
    """Mean score (harmonic mean of NDCG@50 and recall@50) when ranking the top-K by `scores`; nh = hidden per query."""
    o = torch.argsort(scores, 1, descending=True)[:, :50]
    hit = torch.gather(lab, 1, o).cpu().numpy()
    dcg = (hit * W[None, :hit.shape[1]]).sum(1)
    ndcg = dcg / CW[np.minimum(nh, 50)]
    nh = np.maximum(nh, 1)
    ndcg = dcg / CW[np.minimum(nh, 50)]
    rec = hit.sum(1) / nh
    a, b = ndcg.mean(), rec.mean()
    return 2 * a * b / (a + b), a, b


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("name")
    ap.add_argument("--k", type=int, default=256)
    ap.add_argument("--n-train", type=int, default=97000)
    ap.add_argument("--n-valid", type=int, default=3000)
    ap.add_argument("--emb", action="store_true")
    ap.add_argument("--cross", action="store_true")
    ap.add_argument("--ids", action="store_true", help="hashed artist and album embeddings (candidates and visible tracks)")
    ap.add_argument("--nnp", default="", help="frozen item embeddings of this nn_prefix model (e.g. nnp1)")
    ap.add_argument("--vec", default="", help="frozen item vectors data/s2/vec_<name>.npy (dc.s2_vec), in the nnp slot")
    ap.add_argument("--layers", type=int, default=3)
    ap.add_argument("--d", type=int, default=192)
    ap.add_argument("--heads", type=int, default=6)
    ap.add_argument("--drop", type=float, default=0.1)
    ap.add_argument("--lr", type=float, default=5e-4)
    ap.add_argument("--wd", type=float, default=0.01)
    ap.add_argument("--bs", type=int, default=128)
    ap.add_argument("--epochs", type=int, default=8)
    ap.add_argument("--evals-per-epoch", type=int, default=2)
    ap.add_argument("--patience", type=int, default=4)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--dev", default="cuda:0")
    ap.add_argument("--predict", nargs="*", default=["dev", "dev_uniform"])
    ap.add_argument("--predict-only", action="store_true")
    ap.add_argument("--fold", type=int, default=-1, help="train without this fold (query index mod --nfold) and score only its rr_train rows")
    ap.add_argument("--nfold", type=int, default=5)
    ap.add_argument("--extra-train", nargs="*", default=[], help="also train on these labelled sets (dev, dev_uniform): final refit only")
    ap.add_argument("--data", default="", help="tensor folder under data/s2 (default k<K>; k256_v9w = v9w features)")
    ap.add_argument("--cdrop", type=float, default=0.0, help="training only: hide each candidate of a list with this probability "
                    "(padded out of the attention and of the loss), a list-level augmentation; 0 = off")
    ap.add_argument("--tta", type=int, default=0, help="with --predict-only: number of extra prediction passes with candidates hidden (0 = off)")
    ap.add_argument("--tta-p", type=float, default=0.5, help="hiding probability of the --tta passes")
    ap.add_argument("--pred-name", default="", help="with --predict-only: folder under data/preds (default: the model name)")
    ap.add_argument("--fdrop", type=float, default=0.0, help="training only: zero each feature value of a candidate with this probability; 0 = off")
    ap.add_argument("--sdrop", type=float, default=0.0, help="training only: hide each visible track (except the last) with this "
                    "probability in the embedding and cross-attention inputs; 0 = off")
    a = ap.parse_args()
    S2DATA["name"] = a.data
    torch.manual_seed(a.seed); np.random.seed(a.seed)
    dev = torch.device(a.dev)
    torch.backends.cuda.matmul.allow_tf32 = True
    cf = CF(dev) if (a.emb or a.cross) else None
    K = a.k
    nq_all = len(np.load(s2dir(K) / "rr_train.scen.npy"))
    F = np.load(s2dir(K) / "rr_train.X.npy", mmap_mode="r").shape[2]
    nnp = VecTable(dev, a.vec) if a.vec else (NNP(dev, a.nnp) if a.nnp else None)
    net = Net(F, K, d=a.d, h=a.heads, layers=a.layers, drop=a.drop, emb=a.emb, cross=a.cross, ids=a.ids,
              nnp=nnp.dim if nnp else 0).to(dev)
    if a.ids:
        net._ids = Ids(dev)
    if nnp:
        net._nnp = nnp
    MODELS.mkdir(parents=True, exist_ok=True)
    path = MODELS / f"{a.name}.pt"
    log(f"[{a.name}] {sum(p.numel() for p in net.parameters()):,} parameters, F={F}, K={K}")

    if not a.predict_only:
        n_tr = min(a.n_train, nq_all - a.n_valid)
        qtr = Queries("rr_train")
        hptr, _ = load_hidden(qtr)
        if a.fold < 0:
            Dt = load_set("rr_train", K, dev, n=n_tr)
            Dv = load_set("rr_train", K, dev, n=a.n_valid, start=nq_all - a.n_valid)
            nh_v = np.diff(hptr)[nq_all - a.n_valid:]
        else:                                                      # K-fold by query index (same folds as p1/lr)
            Dall = load_set("rr_train", K, dev)
            qi = np.arange(nq_all)
            tr_i = qi[(qi % a.nfold != a.fold) & (qi < n_tr)]
            va_i = qi[(qi % a.nfold != a.fold) & (qi >= nq_all - a.n_valid)]
            ti, vi = torch.from_numpy(tr_i).to(dev), torch.from_numpy(va_i).to(dev)
            Dt = {k: v[ti] for k, v in Dall.items()}
            Dv = {k: v[vi] for k, v in Dall.items()}
            nh_v = np.diff(hptr)[va_i]
            del Dall
            a.n_valid = len(va_i)
        for s in a.extra_train:                                    # final refit: more labelled queries (never holdout)
            assert s in ("dev", "dev_uniform"), s
            De = load_set(s, K, dev)
            Dt = {k: torch.cat([Dt[k], De[k]]) for k in Dt}
            log(f"[{a.name}] + {len(De['scen']):,} training queries from {s}")
            del De
        keep = torch.nonzero(Dt["lab"].sum(1) > 0).squeeze(1)
        log(f"[{a.name}] train {n_tr:,} queries ({len(keep):,} with a positive in the top {K}), valid {a.n_valid:,}")
        base = metric_topk(-torch.arange(K, device=dev, dtype=torch.float32)[None].expand(a.n_valid, K), Dv["lab"], nh_v)
        log(f"[{a.name}] valid, first-pass order: score {base[0]:.4f} (ndcg {base[1]:.4f}, recall {base[2]:.4f})")
        opt = torch.optim.AdamW(net.parameters(), lr=a.lr, weight_decay=a.wd)
        steps_ep = math.ceil(len(keep) / a.bs)
        total = steps_ep * a.epochs
        warm = min(500, total // 10)
        sched = torch.optim.lr_scheduler.LambdaLR(opt, lambda t: min(1, (t + 1) / warm) * 0.5 * (1 + math.cos(math.pi * min(t, total) / total)))
        eval_every = max(1, steps_ep // a.evals_per_epoch)
        best, bad, step, t0 = -1, 0, 0, time.time()
        run_loss = 0.0
        for ep in range(a.epochs):
            perm = keep[torch.randperm(len(keep), device=dev)]
            for b in batches(Dt, perm, a.bs):
                if a.cdrop > 0:                                    # hidden candidates keep their first-pass position
                    dm = (torch.rand(b["tid"].shape, device=b["tid"].device) < a.cdrop) & (b["tid"] >= 0)
                    b["tid"] = b["tid"].masked_fill(dm, -1)
                    b["lab"] = b["lab"].masked_fill(dm, 0)
                if a.fdrop > 0:                                    # zero random feature values of the candidates
                    b["X"] = b["X"] * (torch.rand(b["X"].shape, device=b["X"].device) >= a.fdrop)
                if a.sdrop > 0:                                    # hide visible tracks of the cross-attention memory
                    sm = (torch.rand(b["seeds"].shape, device=b["seeds"].device) < a.sdrop) & (b["seeds"] >= 0)
                    sm[:, -1] = False                              # the last visible track always stays
                    b["seeds"] = b["seeds"].masked_fill(sm, -1)
                with torch.autocast("cuda", dtype=torch.bfloat16):
                    s = net(b, cf)
                loss = listwise_loss(s, b["lab"])
                opt.zero_grad(set_to_none=True)
                loss.backward()
                torch.nn.utils.clip_grad_norm_(net.parameters(), 1.0)
                opt.step(); sched.step(); step += 1
                run_loss = 0.98 * run_loss + 0.02 * loss.item() if step > 1 else loss.item()
                if step % eval_every == 0:
                    sc = metric_topk(predict(net, Dv, cf), Dv["lab"], nh_v)
                    msg = f"[{a.name}] ep {ep} step {step}/{total} loss {run_loss:.4f} valid {sc[0]:.4f} (ndcg {sc[1]:.4f} rec {sc[2]:.4f}) {time.time() - t0:.0f}s"
                    if sc[0] > best:
                        best, bad = sc[0], 0
                        torch.save(net.state_dict(), path)
                        msg += " *"
                    else:
                        bad += 1
                    log(msg)
                    if bad >= a.patience:
                        break
            if bad >= a.patience:
                log(f"[{a.name}] early stop"); break
        log(f"[{a.name}] best valid {best:.4f} (first pass {base[0]:.4f})")
        (MODELS / f"{a.name}.json").write_text(json.dumps({"args": vars(a), "best_valid": best, "first_pass_valid": base[0]}, indent=1))
        del Dt, Dv
        torch.cuda.empty_cache()

    net.load_state_dict(torch.load(path, map_location=dev))
    if a.predict_only and a.tta > 0:
        TTA[0], TTA[1] = a.tta, a.tta_p
    from dc.common import FEATS
    for s in (["rr_train"] + a.predict if a.fold >= 0 else a.predict):
        D = load_set(s, K, dev)
        oof = a.fold >= 0 and s == "rr_train"
        if oof:                                                    # out of fold: only the queries of this fold
            fq = torch.arange(len(D["scen"]), device=dev) % a.nfold == a.fold
            D = {k: v[fq] for k, v in D.items()}
            sc_f = predict(net, D, cf).clamp(-50, 50).cpu().numpy()
            sc = np.full((nq_all, K), np.nan, np.float32)
            sc[fq.cpu().numpy()] = sc_f
        else:
            sc = predict(net, D, cf).clamp(-50, 50).cpu().numpy()
        rows = np.load(s2dir(K) / f"{s}.rows.npy")
        k = np.load(FEATS / "v8" / f"{s}.keys.npz")
        ptr = k["ptr"]
        p1f = s2dir(K) / "p1.txt"
        p1 = np.load(DATA / (p1f.read_text().strip() if p1f.exists() else "p1/lr") / f"{s}.npy").astype(np.float64)
        nq = len(ptr) - 1
        r = np.repeat(np.arange(nq), np.diff(ptr))
        v = np.where(np.isfinite(p1), p1, -1e30)
        o = np.lexsort((-v, r))
        pos = np.empty(len(o), np.int64)
        pos[o] = np.arange(len(o)) - ptr[r[o]]
        pred = (-pos / 1000.0).astype(np.float32)                 # beyond top K: first-pass order, below every top-K row
        ok = rows >= 0
        pred[rows[ok]] = sc[ok] + 100.0
        if oof:
            pred[np.arange(nq)[r] % a.nfold != a.fold] = np.nan
        pdir = DATA / "preds" / (a.pred_name or a.name)
        pdir.mkdir(parents=True, exist_ok=True)
        np.save(pdir / f"{s}.npy", pred)
        log(f"[{a.name}] {s}: predictions written ({len(pred):,} rows)")
        del D
    log(f"[{a.name}] S2 TRAIN DONE")


if __name__ == "__main__":
    main()
