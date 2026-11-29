"""Mult-VAE (Liang et al., 2018) trained as "visible part -> rest of the playlist", scored on the v8 candidate rows.

A different family from the existing ones (kNN, EASE, transformer "début -> suite", contrastive playlist kNN):
a variational bottleneck over the bag of tracks with a multinomial likelihood over the N most frequent tracks.

Training (base `val` only, so every query set is leak-free): each base playlist gives one example per epoch.
  input  = its first k tracks (k drawn like the test scenarios: 1, 5, 10, 25), or with prob. P_RAND a random half
  target = its other tracks (inside the top N); loss = mean multinomial NLL over the target + beta * KL (annealed)
Scoring: input = the query's visible tracks inside the top N; score of a v8 row = log-softmax of its track
(NaN when the track is outside the top N or the query has no visible track in it, e.g. "titre seul").

  python -m dc.scout_vae
  env: SCV_N (250000 tracks), SCV_EPOCHS (8), SCV_SEEDS ("0 1 2 3"), SCV_NAME (scv), NN_VER (v8), NN_SETS,
       SCV_HID (600), SCV_LAT (200), SCV_BS (1024), SCV_LR (1e-3), SCV_BETA (0.2), SCV_PRAND (0.3)
  -> data/nn/<SCV_NAME>_s<seed>/<set>.npy  one float32 per v8 row, for each seed
  -> data/nn/<SCV_NAME>/<set>.npy          mean over the seeds (the column to plug in)
"""
import os
import time

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

from dc.common import DATA, FEATS, Base, Queries, hm, load_hidden, log, per_query

N = int(os.environ.get("SCV_N", 250000))
EPOCHS = int(os.environ.get("SCV_EPOCHS", 8))
SEEDS = [int(s) for s in os.environ.get("SCV_SEEDS", "0 1 2 3").split()]
NAME = os.environ.get("SCV_NAME", "scv")
VER = os.environ.get("NN_VER", "v8")
SETS = os.environ.get("NN_SETS", "dev rr_train dev_uniform holdout test").split()
HID, LAT = int(os.environ.get("SCV_HID", 600)), int(os.environ.get("SCV_LAT", 200))
BS, LR = int(os.environ.get("SCV_BS", 1024)), float(os.environ.get("SCV_LR", 1e-3))
BETA, PRAND = float(os.environ.get("SCV_BETA", 0.2)), float(os.environ.get("SCV_PRAND", 0.3))
MAX_STEPS = int(os.environ.get("SCV_MAX_STEPS", 0))          # smoke tests only
dev = torch.device("cuda" if torch.cuda.is_available() else "cpu")
KS = np.array([1, 5, 10, 10, 10, 10, 10, 25])                  # prefix lengths, roughly the test mix


class VAE(nn.Module):
    def __init__(self):
        super().__init__()
        self.enc = nn.EmbeddingBag(N, HID, mode="sum")          # = first dense layer on a sparse, L2-normalised input
        self.b1 = nn.Parameter(torch.zeros(HID))
        self.mu, self.lv = nn.Linear(HID, LAT), nn.Linear(HID, LAT)
        self.d1, self.out = nn.Linear(LAT, HID), nn.Linear(HID, N)
        nn.init.normal_(self.enc.weight, std=0.01)

    def forward(self, idx, off, w, sample):
        h = torch.tanh(self.enc(idx, off, per_sample_weights=w) + self.b1)
        mu, lv = self.mu(h), self.lv(h)
        z = mu + torch.randn_like(mu) * torch.exp(0.5 * lv) if sample else mu
        return self.out(torch.tanh(self.d1(z))), mu, lv


def bag(lists):
    """EmbeddingBag inputs from a list of column arrays, weights 1/sqrt(k)."""
    lens = np.array([len(x) for x in lists])
    idx = np.concatenate(lists).astype(np.int64)
    off = np.concatenate([[0], np.cumsum(lens)[:-1]]).astype(np.int64)
    w = np.repeat(1.0 / np.sqrt(np.maximum(lens, 1)), lens).astype(np.float32)
    return torch.from_numpy(idx).to(dev), torch.from_numpy(off).to(dev), torch.from_numpy(w).to(dev)


def train(base, col, seed):
    rng = np.random.default_rng(seed)
    torch.manual_seed(seed)
    seq, ptr = np.asarray(base.seq), base.indptr
    rows = np.flatnonzero(base.lens >= 3)
    model = VAE().to(dev)
    opt = torch.optim.Adam(model.parameters(), lr=LR)
    steps_ep = len(rows) // BS
    total = steps_ep * EPOCHS if not MAX_STEPS else MAX_STEPS
    step, t0 = 0, time.time()
    for ep in range(EPOCHS):
        rng.shuffle(rows)
        run = 0.0
        for b in range(steps_ep):
            ins, tgr, tgc = [], [], []
            for r in rows[b * BS:(b + 1) * BS]:
                c = col[seq[ptr[r]:ptr[r + 1]]]
                n = len(c)
                if rng.random() < PRAND:
                    m = rng.random(n) < 0.5
                else:
                    k = min(int(rng.choice(KS)), n - 1)
                    m = np.zeros(n, bool)
                    m[:k] = True
                i, t = c[m], c[~m]
                i, t = i[i >= 0], t[t >= 0]
                if len(i) == 0 or len(t) == 0:
                    continue
                tgr.append(np.full(len(t), len(ins)))
                tgc.append(t)
                ins.append(i)
            if not ins:
                continue
            idx, off, w = bag(ins)
            logits, mu, lv = model(idx, off, w, sample=True)
            lp = F.log_softmax(logits, dim=1)
            tr = torch.from_numpy(np.concatenate(tgr)).to(dev)
            tc = torch.from_numpy(np.concatenate(tgc).astype(np.int64)).to(dev)
            cnt = torch.bincount(tr, minlength=len(ins)).float()
            nll = -(lp[tr, tc] / cnt[tr]).sum() / len(ins)        # every playlist weighs the same, like Recall@50
            kl = (-0.5 * (1 + lv - mu ** 2 - lv.exp()).sum(1)).mean()
            beta = BETA * min(1.0, step / max(1, 0.3 * total))
            loss = nll + beta * kl
            opt.zero_grad(set_to_none=True)
            loss.backward()
            opt.step()
            run += nll.item()
            step += 1
            if step % 200 == 0:
                log(f"[{NAME} s{seed}] ep {ep} step {step}/{total} nll {run / 200:.3f} kl {kl.item():.1f} beta {beta:.3f} ({time.time() - t0:.0f}s)")
                run = 0.0
            if MAX_STEPS and step >= MAX_STEPS:
                return model.eval()
    return model.eval()


@torch.no_grad()
def score_set(model, col, q, ptr, tid):
    out = np.full(len(tid), np.nan, np.float32)
    cc = np.where((tid >= 0) & (tid < len(col)), col[np.clip(tid, 0, len(col) - 1)], -1)
    for lo in range(0, q.n, 2048):
        hi = min(lo + 2048, q.n)
        ins, has = [], np.zeros(hi - lo, bool)
        for i in range(lo, hi):
            s = q.seeds(i)
            c = col[s[(s >= 0) & (s < len(col))]]
            c = c[c >= 0]
            has[i - lo] = len(c) > 0
            ins.append(c if len(c) else np.zeros(1, np.int32))
        idx, off, w = bag(ins)
        logits, _, _ = model(idx, off, w, sample=False)
        lp = F.log_softmax(logits, dim=1)
        a, b = ptr[lo], ptr[hi]
        r = np.repeat(np.arange(lo, hi), np.diff(ptr[lo:hi + 1])) - lo
        c = cc[a:b]
        ok = (c >= 0) & has[r]
        o = out[a:b]
        o[ok] = lp[torch.from_numpy(r[ok]).to(dev), torch.from_numpy(c[ok].astype(np.int64)).to(dev)].cpu().numpy()
    return out


def quick(q, k, sc, tag):
    hid = load_hidden(q)
    r = np.repeat(np.arange(q.n), np.diff(k["ptr"]))
    o = np.lexsort((k["tid"], -np.nan_to_num(sc, nan=-1e9), r))
    nd, rc = per_query(k["ptr"], k["tid"][o], *hid)
    m = q.n_seeds() > 0
    log(f"[{tag}] dev, order alone over the v8 rows (queries with seeds): score {hm(nd[m].mean(), rc[m].mean()):.4f} "
        f"ndcg {nd[m].mean():.4f} recall {rc[m].mean():.4f} · rows without score {np.isnan(sc).mean():.3f}")


def main():
    base = Base("val")
    top = np.argsort(-base.freq, kind="stable")[:N]
    col = np.full(base.n_items, -1, np.int32)
    col[top] = np.arange(N, dtype=np.int32)
    log(f"[{NAME}] top {N:,} tracks cover {base.freq[top].sum() / base.freq.sum():.1%} of the occurrences; "
        f"{EPOCHS} epochs, seeds {SEEDS}, device {dev}")
    keys = {s: np.load(FEATS / VER / f"{s}.keys.npz") for s in SETS}
    qs = {s: Queries(s) for s in SETS}
    for s in SETS:
        assert len(keys[s]["ptr"]) - 1 == qs[s].n and (keys[s]["qid"] == qs[s].qid).all()
    acc = {s: None for s in SETS}
    for seed in SEEDS:
        model = train(base, col, seed)
        d = DATA / "nn" / f"{NAME}_s{seed}"
        d.mkdir(parents=True, exist_ok=True)
        for s in SETS:
            sc = score_set(model, col, qs[s], keys[s]["ptr"], keys[s]["tid"])
            np.save(d / f"{s}.npy", sc)
            acc[s] = sc.astype(np.float64) if acc[s] is None else acc[s] + sc
            if s == "dev":
                quick(qs[s], keys[s], sc, f"{NAME}_s{seed}")
        del model
        torch.cuda.empty_cache()
    d = DATA / "nn" / NAME
    d.mkdir(parents=True, exist_ok=True)
    for s in SETS:
        sc = (acc[s] / len(SEEDS)).astype(np.float32)
        np.save(d / f"{s}.npy", sc)
        if s == "dev":
            quick(qs[s], keys[s], sc, f"{NAME} mean of {len(SEEDS)}")
    log(f"[{NAME}] SCV DONE")


if __name__ == "__main__":
    main()
