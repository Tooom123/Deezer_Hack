"""S1 neural scorer (started from dc/nn_prefix.py): causal transformer "visible part of a playlist -> tracks that come
later", trained on base `val` only (leak-free for every validation set), sampled softmax with logQ correction.

Changes against nn_prefix:
- hybrid item vector, shared by input and output (tied): id embedding (tracks seen >= NN_MINF times, else a shared
  "rare" row) + artist embedding + album embedding + linear projection of the organiser's collaborative vector
  (meta/cf.npy, 59 % of tracks). Every track gets a vector, so (almost) every candidate row gets a score.
- title as a real token at position 0 (learned "no title" and "unknown title" rows), NN_TITLE=1.
- stability: global gradient clipping that includes the sparse embedding tables, L2 penalty on the item vectors used
  in the step, logits in float32.
- negatives drawn over the whole track space (freq^0.75), NN_NNEG shared negatives per step.

  python -m dc.s1_prefix     env: NN_NAME (s1a), NN_D, NN_LAYERS, NN_MINF, NN_MINUTES, NN_TITLE, NN_LR, NN_NNEG,
                                  NN_DROP, NN_L2, NN_HYB (1: artist+album+cf parts), NN_SEED, NN_LOAD, NN_VER, NN_SETS
  -> data/nn/<NN_NAME>/<set>.npy    one float32 score per v8 feature row (NaN: query without any input)
"""
import math
import os
import time

import numpy as np
import torch
import torch.nn as nn

from dc.common import DATA, FEATS, MODELS, Base, Queries, load_hidden, log, per_query, hm

NAME = os.environ.get("NN_NAME", "s1a")
D = int(os.environ.get("NN_D", 256))
LAYERS = int(os.environ.get("NN_LAYERS", 4))
HEADS = 4
MINF = int(os.environ.get("NN_MINF", 3))
MINUTES = float(os.environ.get("NN_MINUTES", 30))
TITLE = int(os.environ.get("NN_TITLE", 0))
HYB = int(os.environ.get("NN_HYB", 1))
VER = os.environ.get("NN_VER", "v8")
SETS = os.environ.get("NN_SETS", "dev rr_train dev_uniform holdout test").split()
NNEG = int(os.environ.get("NN_NNEG", 32768))
DROP = float(os.environ.get("NN_DROP", 0.1))
L2 = float(os.environ.get("NN_L2", 0.0))
SEED = int(os.environ.get("NN_SEED", 2026))
SHIFT = float(os.environ.get("NN_SHIFT", 0.0))               # share of ordered samples cut from a random offset
HARD = int(os.environ.get("NN_HARD", 0))                    # extra negatives drawn among the artists of the positives
AUDIO = int(os.environ.get("NN_AUDIO", 0))                  # 1: + projection of the PCA audio vectors (data/audio_small)
NEXT = int(os.environ.get("NN_NEXT", 0))                    # >0: positives drawn among the NEXT tracks after the cut
SPLR = float(os.environ.get("NN_SPLR", 1.0))                 # learning-rate multiplier of the sparse tables
L, B, NPOS, NCUT = 32, 512, 16, 4
OFF = 1 if TITLE else 0
LP = L + OFF
LR, WARM = float(os.environ.get("NN_LR", 1e-3)), 500
UNKV, PADV, FIRST = 0, 1, 2                                 # id-table rows: rare track, padding, then real ids
RAND_SCEN = 5
dev = torch.device("cuda" if torch.cuda.is_available() else "cpu")
META = DATA / "meta"


def norm_title(t):
    return " ".join(t.lower().split()) if t else ""


class Items(nn.Module):
    """Item vector of any tid (tables have n_items + 2 rows: n_items = padding tid, n_items + 1 = unknown tid)."""

    def __init__(self, vmap, amap, bmap, cf):
        super().__init__()
        self.register_buffer("vmap", vmap)
        self.id = nn.Embedding(int(vmap.max()) + 1, D, sparse=True)
        nn.init.normal_(self.id.weight, std=0.05)
        if HYB:
            self.register_buffer("amap", amap)
            self.register_buffer("bmap", bmap)
            self.register_buffer("cf", cf)
            self.art = nn.Embedding(int(amap.max()) + 1, D, sparse=True)
            self.alb = nn.Embedding(int(bmap.max()) + 1, D, sparse=True)
            nn.init.normal_(self.art.weight, std=0.02)
            nn.init.normal_(self.alb.weight, std=0.02)
            self.cfp = nn.Linear(128, D, bias=False)
            nn.init.normal_(self.cfp.weight, std=0.02)

        if AUDIO:
            self.register_buffer("aud", load_audio(len(vmap) - 2))
            self.audp = nn.Linear(self.aud.shape[1], D, bias=False)
            nn.init.normal_(self.audp.weight, std=0.02)

    def forward(self, t):
        e = self.id(self.vmap[t])
        if HYB:
            e = e + self.art(self.amap[t]) + self.alb(self.bmap[t]) + self.cfp(self.cf[t].float() * (1 / 127.0))
        if AUDIO:
            e = e + self.audp(self.aud[t].float())
        return e


def load_audio(n):
    """Per-tid audio vector table [n + 2, k] float16 (zeros when absent), rows L2-normalised."""
    d = DATA / "audio_small"
    at = np.load(d / "audio_tid.npy").astype(np.int64)
    A = np.load(d / "audio_pca_a.npy").astype(np.float32)
    sc = np.load(d / "audio_scale.npy").astype(np.float32)
    if sc.size == 1:
        A *= float(sc.reshape(-1)[0])
    elif sc.ndim == 1 and len(sc) == len(A):
        A *= sc[:, None]
    elif sc.ndim == 1 and len(sc) == A.shape[1]:
        A *= sc[None, :]
    A /= np.linalg.norm(A, axis=1, keepdims=True) + 1e-6
    tab = np.zeros((n + 2, A.shape[1]), np.float16)
    if len(at) == n and len(A) != n:                           # row index per tid (-1: absent)
        ok = at >= 0
        tab[:n][ok] = A[at[ok]]
    else:                                                      # tid of each row
        ok = (at >= 0) & (at < n)
        tab[at[ok]] = A[ok]
    log(f"[{NAME}] audio vectors: {A.shape}, tids covered {(np.abs(tab[:n]).sum(1) > 0).mean():.3f}")
    return torch.from_numpy(tab)


class Tower(nn.Module):
    def __init__(self, items, n_titles=0):
        super().__init__()
        self.items = items
        self.pos = nn.Parameter(torch.zeros(LP, D))
        self.mode = nn.Parameter(torch.zeros(2, D))
        if TITLE:
            self.temb = nn.Embedding(n_titles, D, sparse=True)
            nn.init.normal_(self.temb.weight, std=0.05)
        layer = nn.TransformerEncoderLayer(D, HEADS, 4 * D, dropout=DROP, batch_first=True, norm_first=True)
        self.enc = nn.TransformerEncoder(layer, LAYERS, enable_nested_tensor=False)
        self.norm = nn.LayerNorm(D)
        self.out = nn.Linear(D, D)
        self.register_buffer("causal", torch.triu(torch.ones(LP, LP, dtype=torch.bool), 1))

    def forward(self, X, mode, T=None):
        """X: [n, L] tids (padding tid after the end). T: [n] title ids. Returns [n, LP, D]: state after each position
        (with a title, position 0 is the title token and position k the state after k tracks)."""
        pad = X == self.pad_tid
        h = self.items(X) + self.mode[mode]
        if TITLE:
            h = torch.cat([self.temb(T)[:, None, :] + self.mode[mode], h], 1)
            pad = torch.cat([torch.zeros_like(pad[:, :1]), pad], 1)
        if mode == 0:
            h = h + self.pos
        h = self.enc(h, mask=self.causal, src_key_padding_mask=pad)
        return self.out(self.norm(h))


def build_tables(base):
    n = base.n_items
    keep = base.freq >= MINF
    vmap = np.full(n + 2, UNKV, np.int64)
    vmap[:n][keep] = np.arange(FIRST, FIRST + int(keep.sum()))
    vmap[n] = PADV
    amap = bmap = cf = None
    if HYB:
        a = np.load(META / "artist.npy").astype(np.int64)
        b = np.load(META / "album.npy").astype(np.int64)
        amap = np.zeros(n + 2, np.int64)
        bmap = np.zeros(n + 2, np.int64)
        amap[:n] = np.where(a >= 0, a + 1, 0)
        bmap[:n] = np.where(b >= 0, b + 1, 0)
        c = np.load(META / "cf.npy", mmap_mode="r")
        cf = np.zeros((n + 2, 128), np.int8)
        cf[:n] = c
        log(f"[{NAME}] artists {amap.max():,} albums {bmap.max():,} cf rows present {(np.abs(cf[:n]).sum(1) > 0).mean():.3f}")
        amap, bmap, cf = torch.from_numpy(amap), torch.from_numpy(bmap), torch.from_numpy(cf)
    return torch.from_numpy(vmap), amap, bmap, cf


TMAP = {}


def title_ids(titles):
    return np.asarray([TMAP.get(norm_title(t), 1) if norm_title(t) else 0 for t in titles], np.int64)


def clean_tids(t, n):
    t = np.asarray(t, np.int64)
    return np.where((t >= 0) & (t < n), t, n + 1)


@torch.no_grad()
def encode_queries(model, q, n_items):
    model.eval()
    ns = q.n_seeds()
    X = np.full((q.n, L), n_items, np.int64)
    last = np.zeros(q.n, np.int64)
    for i in range(q.n):
        s = q.seeds(i)
        s = s[:L] if q.scen[i] == RAND_SCEN else s[-L:]
        X[i, :len(s)] = clean_tids(s, n_items)
        last[i] = len(s) - 1 + OFF
    T = title_ids(q.titles) if TITLE else np.zeros(q.n, np.int64)
    has = (ns > 0) | (T > 0) if TITLE else ns > 0
    last = np.maximum(last, 0)
    H = torch.zeros(q.n, D, device=dev)
    for mode in (0, 1):
        idx = np.where(has & (((q.scen == RAND_SCEN) & (ns > 0)) == bool(mode)))[0]
        for j in range(0, len(idx), 4096):
            b = idx[j:j + 4096]
            with torch.autocast("cuda", dtype=torch.bfloat16, enabled=dev.type == "cuda"):
                h = model(torch.from_numpy(X[b]).to(dev), mode, torch.from_numpy(T[b]).to(dev))
            H[torch.from_numpy(b).to(dev)] = h[torch.arange(len(b), device=dev), torch.from_numpy(last[b]).to(dev)].float()
    return H, has


@torch.no_grad()
def score_rows(model, q, ptr, tid, n_items):
    H, has = encode_queries(model, q, n_items)
    r = np.repeat(np.arange(q.n), np.diff(ptr))
    t = clean_tids(tid, n_items)
    out = np.empty(len(tid), np.float32)
    for j in range(0, len(tid), 1_000_000):
        rr = torch.from_numpy(r[j:j + 1_000_000]).to(dev)
        tt = torch.from_numpy(t[j:j + 1_000_000]).to(dev)
        out[j:j + 1_000_000] = (H[rr] * model.items(tt).float()).sum(1).cpu().numpy()
    out[~has[r]] = np.nan
    return out


@torch.no_grad()
def score_rows_prf(model, q, ptr, tid, p1, n_items, K):
    """Relevance feedback: the visible tracks are extended by the K best rows of the query under the out-of-fold first
    pass `p1` (best first). Every row is scored from the extended prefix, except the pseudo rows themselves: the row
    ranked j-th (0-based) by p1 is scored from the prefix extended by the j pseudo-tracks ranked before it only
    (the model is causal, so these states come from the same forward pass)."""
    model.eval()
    cnt = np.diff(ptr)
    r = np.repeat(np.arange(q.n), cnt)
    o = np.lexsort((-np.nan_to_num(p1, nan=-1e9), r))         # rows grouped by query, best p1 first
    rk = np.empty(len(tid), np.int64)
    rk[o] = np.arange(len(tid)) - ptr[r[o]]
    T = title_ids(q.titles) if TITLE else np.zeros(q.n, np.int64)
    X = np.full((q.n, L), n_items, np.int64)
    nsv = np.zeros(q.n, np.int64)                             # visible tracks kept
    kk = np.minimum(cnt, K)                                   # pseudo-tracks of the query
    for i in range(q.n):
        s = q.seeds(i)
        s = s[:L - K] if q.scen[i] == RAND_SCEN else s[-(L - K):]
        ps = tid[o[ptr[i]:ptr[i] + kk[i]]]
        X[i, :len(s)] = clean_tids(s, n_items)
        X[i, len(s):len(s) + kk[i]] = clean_tids(ps, n_items)
        nsv[i] = len(s)
    mode1 = (q.scen == RAND_SCEN) & (q.n_seeds() > 0)
    Hall = torch.zeros(q.n, LP, D, device=dev, dtype=torch.float16)
    for mode in (0, 1):
        idx = np.where(mode1 == bool(mode))[0]
        for j in range(0, len(idx), 4096):
            b = idx[j:j + 4096]
            with torch.autocast("cuda", dtype=torch.bfloat16, enabled=dev.type == "cuda"):
                h = model(torch.from_numpy(X[b]).to(dev), mode, torch.from_numpy(T[b]).to(dev))
            Hall[torch.from_numpy(b).to(dev)] = h.half()
    npre = nsv[r] + np.where(rk < kk[r], rk, kk[r])            # tracks in the prefix used for each row
    pos = npre - 1 + OFF
    ok = pos >= 0
    if TITLE:
        ok &= (npre > 0) | (T[r] > 0)
    pos = np.maximum(pos, 0)
    t = clean_tids(tid, n_items)
    out = np.empty(len(tid), np.float32)
    for j in range(0, len(tid), 1_000_000):
        rr = torch.from_numpy(r[j:j + 1_000_000]).to(dev)
        pp = torch.from_numpy(pos[j:j + 1_000_000]).to(dev)
        tt = torch.from_numpy(t[j:j + 1_000_000]).to(dev)
        out[j:j + 1_000_000] = (Hall[rr, pp].float() * model.items(tt).float()).sum(1).cpu().numpy()
    out[~ok] = np.nan
    return out


def quick_eval(model, q, ptr, tid, hidden, n_items):
    s = score_rows(model, q, ptr, tid, n_items)
    r = np.repeat(np.arange(q.n), np.diff(ptr))
    o = np.lexsort((tid, -np.nan_to_num(s, nan=-1e9), r))
    nd, rc = per_query(ptr, tid[o], *hidden)
    m = q.n_seeds() > 0
    t0 = q.scen == 0
    return (hm(nd[m].mean(), rc[m].mean()), nd[m].mean(), rc[m].mean(), float(np.isnan(s).mean()),
            hm(nd[t0].mean(), rc[t0].mean()), hm(nd.mean(), rc.mean()))


def main():
    torch.manual_seed(SEED)
    np.random.seed(SEED)
    base = Base("val")
    n_items = base.n_items
    vmap, amap, bmap, cf = build_tables(base)
    n_titles = 0
    if TITLE:
        nt = [norm_title(t) for t in base.titles]
        uniq, cnt = np.unique(np.asarray([t for t in nt if t], dtype=object), return_counts=True)
        TMAP.update({t: i + 2 for i, t in enumerate(uniq[cnt >= 2])})
        n_titles = len(TMAP) + 2
        row_title = torch.from_numpy(title_ids(base.titles)).to(dev)
    items = Items(vmap, amap, bmap, cf)
    model = Tower(items, n_titles).to(dev)
    model.pad_tid = n_items
    log(f"[{NAME}] base val: {base.n_rows:,} playlists, id vocabulary {int(vmap.max()) - 1:,} (freq >= {MINF}), d={D}, "
        f"{LAYERS} layers, hybrid {HYB}, titles {n_titles:,}, lr {LR:g}, negatives {NNEG}, dropout {DROP}, l2 {L2}, shift {SHIFT}, sparse lr x{SPLR}, seed {SEED}, device {dev}")
    seqt = torch.from_numpy(np.asarray(base.seq).astype(np.int64)).to(dev)
    indptr = torch.from_numpy(base.indptr.astype(np.int64)).to(dev)
    lens = indptr[1:] - indptr[:-1]
    rows_ord = torch.nonzero((lens >= 6) & (lens <= 250)).squeeze(1)
    rows_rnd = torch.nonzero((lens >= 35) & (lens <= 250)).squeeze(1)
    nseq = len(seqt)
    f = np.zeros(n_items + 2, np.float64)
    f[:n_items] = base.freq
    corr = torch.from_numpy(0.75 * np.log(np.maximum(f, 1))).float().to(dev)
    cdf = torch.from_numpy(np.cumsum(f ** 0.75) / (f ** 0.75).sum()).to(dev)
    if HARD:                                                   # artist-hard negatives: same artist as a batch positive
        a = amap[:n_items].numpy()
        w = f[:n_items] ** 0.75
        o = np.argsort(a, kind="stable")
        o = o[w[o] > 0]
        acs = np.concatenate([[0.0], np.cumsum(w[o])])
        aptr = np.searchsorted(a[o], np.arange(int(a.max()) + 2))
        h_tid = torch.from_numpy(o).to(dev)
        h_cs = torch.from_numpy(acs).to(dev)
        h_ptr = torch.from_numpy(aptr).to(dev)
        amap_d = amap.to(dev)

        def hard_neg(P):
            src = P.reshape(-1)[torch.randint(P.numel(), (HARD,), device=dev)]
            ar = amap_d[src]
            lo, hi = h_cs[h_ptr[ar]], h_cs[h_ptr[ar + 1]]
            u = lo + torch.rand(HARD, device=dev, dtype=torch.float64) * (hi - lo)
            k = torch.searchsorted(h_cs, u, right=True) - 1
            return h_tid[k.clamp(0, len(h_tid) - 1)]
    arL = torch.arange(L, device=dev)
    ar250 = torch.arange(250, device=dev)

    sparse = [m.weight for m in model.modules() if isinstance(m, nn.Embedding)]
    sid = {id(p) for p in sparse}
    dense = [p for p in model.parameters() if id(p) not in sid]
    opt_e = torch.optim.SparseAdam(sparse, lr=LR)
    opt_d = torch.optim.AdamW(dense, lr=LR, weight_decay=0.01)

    dq = Queries("dev")
    dk = np.load(FEATS / VER / "dev.keys.npz")
    dhid = load_hidden(dq)

    def batch_titles(r):
        if not TITLE:
            return None
        T = row_title[r].clone()
        T[torch.rand(len(r), device=dev) < 0.3] = 0
        return T

    def batch_ordered():
        r = rows_ord[torch.randint(len(rows_ord), (B,), device=dev)]
        ln, st = lens[r], indptr[r]
        if SHIFT > 0:                                           # augmentation: a window starting inside the playlist
            o = (torch.rand(B, device=dev) * (ln - 5).float()).long()
            o = torch.where(torch.rand(B, device=dev) < SHIFT, o, 0)
            ln, st = ln - o, st + o
        X = seqt[(st[:, None] + arL[None, :]).clamp(max=nseq - 1)]
        X = torch.where(arL[None, :] >= ln[:, None], n_items, X)
        kr = 1 + (torch.rand(B, device=dev) * torch.clamp(ln - 1, max=L).float()).long().clamp(max=L - 1)
        first = torch.randint(0, 2, (B,), device=dev) if TITLE else torch.full_like(kr, 1)
        cuts = torch.stack([first, torch.full_like(kr, 5), torch.full_like(kr, 10), kr], 1)
        cvalid = cuts <= ln[:, None] - 1
        span = (ln[:, None, None] - cuts[:, :, None]).clamp(min=1)
        if NEXT > 0:                                            # target: only the NEXT tracks after the cut
            span = span.clamp(max=NEXT)
        span = span.float()
        ppos = (cuts[:, :, None] + (torch.rand(B, NCUT, NPOS, device=dev) * span).long()).clamp(max=250)
        ppos = torch.minimum(ppos, (ln[:, None, None] - 1).expand_as(ppos))
        P = seqt[(st[:, None, None] + ppos).clamp(max=nseq - 1)]
        return X, 0, (cuts - 1 + OFF).clamp(min=0), P, cvalid[:, :, None].expand(-1, -1, NPOS), batch_titles(r)

    def batch_random():
        r = rows_rnd[torch.randint(len(rows_rnd), (B,), device=dev)]
        ln, st = lens[r], indptr[r]
        keys = torch.rand(B, 250, device=dev)
        keys[ar250[None, :] >= ln[:, None]] = 2.0
        perm = keys.argsort(1)
        X = torch.full((B, L), n_items, dtype=torch.long, device=dev)
        X[:, :25] = seqt[st[:, None] + perm[:, :25]]
        j = (25 + (torch.rand(B, NPOS * NCUT, device=dev) * (ln[:, None] - 25).float()).long())
        j = torch.minimum(j, (ln[:, None] - 1).expand_as(j))
        P = seqt[st[:, None] + perm.gather(1, j)].view(B, NCUT, NPOS)
        cuts = torch.full((B, NCUT), 24 + OFF, dtype=torch.long, device=dev)
        w = torch.ones(B, NCUT, NPOS, dtype=torch.bool, device=dev)
        w[:, 1:] = False
        return X, 1, cuts, P, w, batch_titles(r)

    blk = (torch.arange(B, device=dev).repeat_interleave(NCUT)[:, None] * (NCUT * NPOS)
           + torch.arange(NCUT * NPOS, device=dev)[None, :])
    own = torch.arange(B * NCUT, device=dev)[:, None] * NPOS + torch.arange(NPOS, device=dev)[None, :]

    def report(tag, step, el, ema, lr):
        sc, nd, rc, nan, st, al = quick_eval(model, dq, dk["ptr"], dk["tid"], dhid, n_items)
        log(f"[{NAME}] {tag} step {step:,} ({el:.0f} min) loss {ema or 0:.3f} lr {lr:.5f} · dev alone: score {sc:.4f} "
            f"ndcg {nd:.4f} recall {rc:.4f} (rows without score {nan:.3f}) · title-only {st:.4f} · all queries {al:.4f}")
        return sc + (0.1 * st if TITLE else 0)

    def clip_all(maxn=1.0):
        sq = torch.zeros((), device=dev)
        for p in sparse:
            if p.grad is not None:
                p.grad = p.grad.coalesce()
                sq = sq + p.grad._values().float().pow(2).sum()
        for p in dense:
            if p.grad is not None:
                sq = sq + p.grad.float().pow(2).sum()
        nrm = sq.sqrt()
        scale = torch.clamp(maxn / (nrm + 1e-6), max=1.0)
        for p in sparse:
            if p.grad is not None:
                p.grad._values().mul_(scale)
        for p in dense:
            if p.grad is not None:
                p.grad.mul_(scale)
        return nrm

    t0, step, ema, lr, gn = time.time(), 0, None, 0.0, 0.0
    best = -1.0
    ckpt = MODELS / f"nn_{NAME}.pt"
    MODELS.mkdir(parents=True, exist_ok=True)
    loaded = bool(os.environ.get("NN_LOAD")) and ckpt.exists()
    if loaded:
        model.load_state_dict(torch.load(ckpt, map_location=dev))
        log(f"[{NAME}] loaded {ckpt}")
    model.train()
    while not loaded:
        el = (time.time() - t0) / 60
        if el >= MINUTES:
            break
        if step == 300:
            log(f"[{NAME}] {300 / (el * 60):.1f} steps/s, about {int(300 * MINUTES / max(el, 1e-6)):,} steps in {MINUTES:.0f} min")
        prog = el / MINUTES
        lr = LR * min(1.0, (step + 1) / WARM) * (0.05 + 0.95 * 0.5 * (1 + math.cos(math.pi * prog)))
        for o, m in ((opt_e, SPLR), (opt_d, 1.0)):
            for g in o.param_groups:
                g["lr"] = lr * m
        X, mode, cuts, P, w, T = batch_random() if step % 7 == 6 else batch_ordered()
        neg = torch.searchsorted(cdf, torch.rand(NNEG, device=dev, dtype=torch.float64)).clamp(max=n_items - 1)
        if HARD:
            hn = hard_neg(P)
            hbad = torch.isin(hn, P.reshape(-1))               # never a positive of the batch as a hard negative
            neg = torch.cat([neg, hn])
        pool = torch.cat([P.reshape(-1), neg])
        with torch.autocast("cuda", dtype=torch.bfloat16, enabled=dev.type == "cuda"):
            H = model(X, mode, T)
            R = H.gather(1, cuts[:, :, None].expand(-1, -1, D)).reshape(B * NCUT, D)
            E = model.items(pool)
        logits = R.float() @ E.float().t() - corr[pool][None, :]
        s_pos = logits.gather(1, own)
        logits = logits.scatter(1, blk, float("-inf"))
        if HARD:
            logits[:, len(pool) - HARD:][:, hbad] = float("-inf")
        lse = torch.logsumexp(logits, 1, keepdim=True)
        wf = w.reshape(B * NCUT, NPOS).float()
        loss = ((torch.logaddexp(s_pos, lse) - s_pos) * wf).sum() / wf.sum().clamp(min=1)
        tot = loss + (L2 * E.float().pow(2).sum(1).mean() if L2 > 0 else 0)
        opt_e.zero_grad(set_to_none=True)
        opt_d.zero_grad(set_to_none=True)
        tot.backward()
        gn = clip_all(1.0)
        opt_e.step()
        opt_d.step()
        ema = loss.item() if ema is None else 0.98 * ema + 0.02 * loss.item()
        step += 1
        if step % 2000 == 0 or step == 300:
            log(f"[{NAME}] grad norm {float(gn):.3f}")
            sc = report("", step, el, ema, lr)
            if sc >= best:
                best = sc
                torch.save(model.state_dict(), ckpt)
            model.train()

    if not loaded:
        sc = report("last", step, MINUTES, ema, lr)
        if sc >= best:
            torch.save(model.state_dict(), ckpt)
        else:
            model.load_state_dict(torch.load(ckpt, map_location=dev))
            log(f"[{NAME}] last state ({sc:.4f}) below the best ({best:.4f}): best state restored")
    if os.environ.get("NN_PRF"):                               # relevance feedback rescoring (see score_rows_prf)
        K = int(os.environ["NN_PRF"])
        p1dir = DATA / os.environ.get("NN_P1", "p1c/lr")
        out = DATA / "nn" / f"s1p{K}_{NAME}"
        out.mkdir(parents=True, exist_ok=True)
        for s in SETS:
            q = Queries(s)
            k = np.load(FEATS / VER / f"{s}.keys.npz")
            p1 = np.load(p1dir / f"{s}.npy").astype(np.float32)
            assert len(k["ptr"]) - 1 == q.n and (k["qid"] == q.qid).all() and len(p1) == len(k["tid"])
            sc = score_rows_prf(model, q, k["ptr"], k["tid"], p1, n_items, K)
            np.save(out / f"{s}.npy", sc)
            msg = f"[{NAME}] prf k={K} {s}: {len(sc):,} rows, {np.isnan(sc).mean():.4f} without score"
            if s == "dev":
                r = np.repeat(np.arange(q.n), np.diff(k["ptr"]))
                od = np.lexsort((k["tid"], -np.nan_to_num(sc, nan=-1e9), r))
                nd, rc = per_query(k["ptr"], k["tid"][od], *dhid)
                m = q.n_seeds() > 0
                msg += f" · dev alone {hm(nd[m].mean(), rc[m].mean()):.4f} · title-only {hm(nd[q.scen == 0].mean(), rc[q.scen == 0].mean()):.4f}"
            log(msg)
        log(f"[{NAME}] PRF DONE")
        return
    if os.environ.get("NN_EXPORT"):                          # item vectors of every tid, float16 [n_items, D]
        model.eval()
        V = np.empty((n_items, D), np.float16)
        with torch.no_grad():
            for j in range(0, n_items, 1_000_000):
                t = torch.arange(j, min(j + 1_000_000, n_items), device=dev)
                V[j:j + len(t)] = model.items(t).float().cpu().numpy().astype(np.float16)
        np.save(MODELS / f"s1_items_{NAME}.npy", V)
        log(f"[{NAME}] item vectors saved: {MODELS / f's1_items_{NAME}.npy'} {V.shape}")
        if os.environ.get("NN_EXPORT") == "only":
            return
    out = DATA / "nn" / NAME
    out.mkdir(parents=True, exist_ok=True)
    for s in SETS:
        q = Queries(s)
        k = np.load(FEATS / VER / f"{s}.keys.npz")
        assert len(k["ptr"]) - 1 == q.n and (k["qid"] == q.qid).all()
        sc = score_rows(model, q, k["ptr"], k["tid"], n_items)
        np.save(out / f"{s}.npy", sc)
        log(f"[{NAME}] {s}: {len(sc):,} rows scored, {np.isnan(sc).mean():.3f} without score")
    report("final", step, MINUTES, ema, lr)
    log(f"[{NAME}] DONE")


if __name__ == "__main__":
    main()
