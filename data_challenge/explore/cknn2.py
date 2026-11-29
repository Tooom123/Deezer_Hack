"""E3 v2: contrastive playlist neighbourhood with the TITLE in the query tower, and production of its two scores for
every set (one value per v8 row), in the orchestrator's `data/nn/<name>/<set>.npy` format.

  query tower   = [masked mean of the item vectors of the visible tracks ; mean of the word embeddings of the title]
                  -> MLP -> L2 norm.   Training cuts follow the test mix: title only 10 %, title + 1 10 %, 5 without
                  title 10 %, 10 without title 10 %, title + 10 50 %, title + 25 random 10 %.
  target tower  = masked mean of the item vectors of the continuation -> MLP -> L2 norm
  item vector   = id embedding (base frequency >= 3) + linear map of the frozen collaborative embedding
  InfoNCE, in-batch negatives, batch 2,048, temperature 0.05, STEPS steps; trained on base `val` playlists only, so no
  query of rr_train / dev / holdout / lock is ever seen: every set is out of sample without folds.
Scores per (query, candidate) row:
  x_cknn_vote   vote of the K nearest base playlists (continuation tower over their whole content), weights =
                min-max similarity ^ 3  (base `val` for the validation sets, `full` for the test)
  x_cknn_item   query vector . continuation-tower vector of the candidate alone
  python -m explore.cknn2 train            -> /vol/explore/cknn2/model.pt
  python -m explore.cknn2 score <set>...   -> /vol/explore/nn/x_cknn_vote/<set>.npy, x_cknn_item/<set>.npy
  BENCH9=1 python -m explore.cknn2 bench   -> gain on the up-to-date bench (rows of rr_train)
Env: CK_D (256), CK_STEPS (6000), CK_K (300), CK_TAG ("" -> output names x_cknn_*<tag>).
"""
import os
import sys
import zlib

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

from dc.common import DATA, FEATS, Base, Queries, log, mode_of
from explore.softknn import vote
from explore.title_tok import toks
from explore.xc import X

D = int(os.environ.get("CK_D", 256))
STEPS = int(os.environ.get("CK_STEPS", 6000))
K = int(os.environ.get("CK_K", 300))
TAG = os.environ.get("CK_TAG", "")
NEXT = int(os.environ.get("CK_NEXT", 0))          # > 0: the positive of a prefix is only its next NEXT tracks
LAST = bool(os.environ.get("CK_LAST"))            # query tower also sees the mean of the last 3 visible tracks
NOID = bool(os.environ.get("CK_NOID"))            # no id embedding: item vector = projection of the collaborative embedding only
BATCH, TAU, MAXQ, MAXT, MAXW, NHASH = 2048, 0.05, 25, 64, 6, 50_000
OUT = X / f"cknn2{TAG}"
dev = "cuda"


class Towers(nn.Module):
    def __init__(self, n_rows, n_words):
        super().__init__()
        self.emb = nn.Embedding(n_rows, D, sparse=True)
        nn.init.normal_(self.emb.weight, std=0.02)
        self.word = nn.Embedding(n_words, D, padding_idx=0)
        nn.init.normal_(self.word.weight, std=0.02)
        self.proj = nn.Linear(128, D)
        qin = (3 if LAST else 2) * D
        self.q = nn.Sequential(nn.Linear(qin, 2 * D), nn.GELU(), nn.Linear(2 * D, D))
        self.qskip = nn.Linear(qin, D)
        self.t = nn.Sequential(nn.Linear(D, 2 * D), nn.GELU(), nn.Linear(2 * D, D))

    def items(self, tid, row, cf, cfn):
        e = cf[tid].float() / cfn[tid].clamp(min=1e-9).unsqueeze(-1)
        if NOID:
            return self.proj(e)
        return self.emb(row[tid]) + self.proj(e)

    def pool(self, tid, mask, row, cf, cfn):
        x = self.items(tid, row, cf, cfn) * mask.unsqueeze(-1)
        return x.sum(1) / mask.sum(1, keepdim=True).clamp(min=1)

    def enc_q(self, tid, mask, words, row, cf, cfn):
        iv = self.items(tid, row, cf, cfn)
        p = (iv * mask.unsqueeze(-1)).sum(1) / mask.sum(1, keepdim=True).clamp(min=1)
        wm = (words > 0).float()
        w = (self.word(words) * wm.unsqueeze(-1)).sum(1) / wm.sum(1, keepdim=True).clamp(min=1)
        parts = [p, w]
        if LAST:
            lm = mask * ((mask.flip(1).cumsum(1).flip(1)) <= 3).float()
            parts.append((iv * lm.unsqueeze(-1)).sum(1) / lm.sum(1, keepdim=True).clamp(min=1))
        x = torch.cat(parts, dim=-1)
        return F.normalize(self.qskip(x) + self.q(x), dim=-1)

    def enc_t(self, tid, mask, row, cf, cfn):
        p = self.pool(tid, mask, row, cf, cfn)
        return F.normalize(p + self.t(p), dim=-1)

    def enc_item(self, tid, row, cf, cfn):
        p = self.items(tid, row, cf, cfn)
        return F.normalize(p + self.t(p), dim=-1)


def pad(lists, width):
    out = np.zeros((len(lists), width), np.int64)
    m = np.zeros((len(lists), width), np.float32)
    for i, l in enumerate(lists):
        l = l[:width]
        out[i, :len(l)] = l
        m[i, :len(l)] = 1
    return torch.from_numpy(out).to(dev), torch.from_numpy(m).to(dev)


def word_ids(title, vocab):
    """Up to MAXW ids: known words 1..len(vocab), unknown words in NHASH stable hash buckets after them."""
    out = []
    for w in toks(title or "")[:MAXW]:
        out.append(vocab.get(w) or 1 + len(vocab) + zlib.crc32(w.encode("utf-8")) % NHASH)
    return out


def pad_words(lists):
    out = np.zeros((len(lists), MAXW), np.int64)
    for i, l in enumerate(lists):
        out[i, :len(l)] = l
    return torch.from_numpy(out).to(dev)


def common():
    cf = torch.from_numpy(np.load(DATA / "meta" / "cf.npy")).to(dev)
    cfn = torch.from_numpy(np.load(DATA / "meta" / "cf_norm.npy")).to(dev)
    return cf, cfn


def train():
    OUT.mkdir(parents=True, exist_ok=True)
    seed = int(os.environ.get("CK_SEED", 0))
    torch.manual_seed(seed)
    rng = np.random.default_rng(seed)
    base = Base("val")
    SEQ = np.asarray(base.seq)
    indptr, lens = base.indptr, base.lens
    row_np = np.zeros(base.n_items, np.int64)
    known = np.where(base.freq >= 3)[0]
    row_np[known] = 1 + np.arange(len(known))
    titles = base.titles
    cnt = {}
    for t in titles:
        for w in set(toks(t or "")):
            cnt[w] = cnt.get(w, 0) + 1
    vocab = {w: i + 1 for i, w in enumerate(sorted(w for w, c in cnt.items() if c >= 3))}
    log(f"id embeddings: {len(known):,} tracks; title words: {len(vocab):,} (+ {NHASH:,} hash buckets); {base.n_rows:,} base playlists")
    wid = [word_ids(t, vocab) for t in titles]
    row = torch.from_numpy(row_np).to(dev)
    cf, cfn = common()
    model = Towers(len(known) + 1, 1 + len(vocab) + NHASH).to(dev)
    opt_s = torch.optim.SparseAdam(list(model.emb.parameters()), lr=2e-3)
    opt_d = torch.optim.Adam([p for n, p in model.named_parameters() if not n.startswith("emb.")], lr=1e-3)
    ok = np.where((lens >= 12) & (lens <= 250))[0]
    for step in range(STEPS):
        rows = rng.choice(ok, BATCH, replace=False)
        ql, tl, wl = [], [], []
        u = rng.random(BATCH)
        for r, x in zip(rows, u):
            pl = SEQ[indptr[r]:indptr[r + 1]]
            n = len(pl)
            use_title = True
            if x < 0.1:
                k = 0
            elif x < 0.2:
                k = 1
            elif x < 0.3:
                k, use_title = 5, False
            elif x < 0.4:
                k, use_title = 10, False
            elif x < 0.9 or n < 35:
                k = 10
            else:
                k = -1
            if k < 0:
                m = np.zeros(n, bool)
                m[rng.choice(n, 25, replace=False)] = True
                a, b = pl[m], pl[~m]
            else:
                a, b = pl[:k], pl[k:]
            w = wid[r] if use_title else []
            if k == 0 and not w:                              # no title, no track: fall back on one track
                a, b = pl[:1], pl[1:]
            if NEXT and k >= 0:
                b = b[:NEXT]
            elif len(b) > MAXT:
                b = b[np.sort(rng.choice(len(b), MAXT, replace=False))]
            ql.append(a); tl.append(b); wl.append(w)
        qt, qm = pad(ql, MAXQ)
        tt, tm = pad(tl, MAXT)
        zq = model.enc_q(qt, qm, pad_words(wl), row, cf, cfn)
        zt = model.enc_t(tt, tm, row, cf, cfn)
        logits = zq @ zt.T / TAU
        y = torch.arange(BATCH, device=dev)
        loss = (F.cross_entropy(logits, y) + F.cross_entropy(logits.T, y)) / 2
        opt_s.zero_grad(); opt_d.zero_grad()
        loss.backward()
        opt_s.step(); opt_d.step()
        if step % 500 == 0 or step == STEPS - 1:
            log(f"   step {step}: loss {loss.item():.3f}, in-batch top-1 {(logits.argmax(1) == y).float().mean().item():.3f}")
    torch.save({"state": model.state_dict(), "row": row_np, "vocab": vocab}, OUT / "model.pt")
    log("model saved")


def load():
    ck = torch.load(OUT / "model.pt", weights_only=False)
    model = Towers(int(ck["row"].max()) + 1, 1 + len(ck["vocab"]) + NHASH).to(dev)
    model.load_state_dict(ck["state"])
    model.eval()
    return model, torch.from_numpy(ck["row"]).to(dev), ck["vocab"]


def score(sets):
    model, row, vocab = load()
    cf, cfn = common()
    n_known = len(row)
    for mode in ("val", "full"):
        todo = [s for s in sets if mode_of(s) == mode]
        if not todo:
            continue
        base = Base(mode)
        SEQ = np.asarray(base.seq)
        indptr = base.indptr
        Bv = torch.zeros((base.n_rows, D), device=dev)
        with torch.no_grad():
            for r0 in range(0, base.n_rows, 4096):
                r1 = min(r0 + 4096, base.n_rows)
                tt, tm = pad([np.minimum(SEQ[indptr[r]:indptr[r + 1]], n_known - 1) for r in range(r0, r1)], 200)
                Bv[r0:r1] = model.enc_t(tt, tm, row, cf, cfn)
        log(f"base `{mode}` encoded ({base.n_rows:,} playlists)")
        for s in todo:
            q = Queries(s)
            k = np.load(FEATS / "v8" / f"{s}.keys.npz")
            ptr, tid = k["ptr"], k["tid"]
            assert (k["qid"] == q.qid).all()
            qi = np.repeat(np.arange(q.n), np.diff(ptr))
            idx = np.zeros((q.n, K), np.int64); sim = np.zeros((q.n, K), np.float32)
            item = np.zeros(len(tid), np.float32)
            with torch.no_grad():
                for c0 in range(0, q.n, 512):
                    c1 = min(c0 + 512, q.n)
                    qt, qm = pad([np.minimum(q.seeds(i), n_known - 1) for i in range(c0, c1)], MAXQ)
                    zq = model.enc_q(qt, qm, pad_words([word_ids(q.titles[i], vocab) for i in range(c0, c1)]), row, cf, cfn)
                    sv, ix = (zq @ Bv.T).topk(K, dim=1)
                    idx[c0:c1], sim[c0:c1] = ix.cpu().numpy(), sv.cpu().numpy()
                    a, e = ptr[c0], ptr[c1]
                    if e > a:
                        ct = torch.from_numpy(np.minimum(tid[a:e], n_known - 1).astype(np.int64)).to(dev)
                        zi = model.enc_item(ct, row, cf, cfn)
                        item[a:e] = (zi * zq[torch.from_numpy(qi[a:e] - c0).to(dev)]).sum(1).cpu().numpy()
            votes = vote(base, q, idx, sim, False)
            vs = np.zeros(len(tid), np.float32)
            for i, (t, sc) in enumerate(votes):
                a, e = ptr[i], ptr[i + 1]
                if len(t) == 0 or a == e:
                    continue
                o = np.argsort(t)
                p = np.clip(np.searchsorted(t[o], tid[a:e]), 0, len(t) - 1)
                vs[a:e] = np.where(t[o][p] == tid[a:e], sc[o][p] / sc[0], 0)
            for name, arr in ((f"x_cknn_vote{TAG}", vs), (f"x_cknn_item{TAG}", item)):
                d = X / "nn" / name
                d.mkdir(parents=True, exist_ok=True)
                np.save(d / f"{s}.npy", arr)
            log(f"[cknn2] {s}: {q.n:,} queries, {len(tid):,} rows written; mean best similarity {sim.max(1).mean():.3f}")
        del Bv


def bench():
    from dc.common import hm
    from explore.bench import Bench
    from explore.stfeats import rank_in_query
    b = Bench()
    extra = {}
    for name in (f"x_cknn_vote{TAG}", f"x_cknn_item{TAG}"):
        s = np.load(X / "nn" / name / "rr_train.npy", mmap_mode="r")[b.rows].astype(np.float64)
        nd, rc = b.evaluate(s[b.n_tr:])
        scen = b.q.scen[b.na:]
        log(f"[{name}] alone on the 500 candidates: score {hm(nd.mean(), rc.mean()):.4f} | title only {hm(nd[scen == 0].mean(), rc[scen == 0].mean()):.4f}, "
            f"title + 1 {hm(nd[scen == 1].mean(), rc[scen == 1].mean()):.4f}, title + 10 {hm(nd[scen == 4].mean(), rc[scen == 4].mean()):.4f}")
        best = np.zeros(len(b.sel)); np.maximum.at(best, b.qi, s)
        extra[name] = s
        extra[name + "_rank"] = rank_in_query(s, b.qi, b.ptr).astype(np.float32)
        extra[name + "_gap"] = best[b.qi] - s
    b.run(f"cknn2{TAG}", extra=extra)


if __name__ == "__main__":
    {"train": train, "bench": bench}.get(sys.argv[1], lambda: score(sys.argv[2:]))()
