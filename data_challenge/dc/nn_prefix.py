"""Neural candidate scorer: a small causal transformer that maps the visible part of a playlist to a vector, trained
so that this vector scores the tracks that come LATER in the same playlist above sampled negatives (the task itself:
"given the first k tracks, which tracks follow"). Its score of every (query, candidate) row becomes re-ranker features.

Trained on base `val` only (no held-out playlist), so the scores of rr_train / dev / holdout rows are leak-free; the
same model scores the test rows. Two input modes: ordered prefix (cuts at 1, 5, 10 and a random length) and
"25 random tracks" (no positions). Tied input/output embeddings, sampled softmax with a popularity (logQ) correction.

  python -m dc.nn_prefix            env: NN_NAME (nnp1), NN_D (256), NN_LAYERS (4), NN_MINF (3), NN_MINUTES (35),
                                         NN_VER (v8: feature version whose rows are scored), NN_SETS
  -> data/nn/<NN_NAME>/<set>.npy    one float32 score per feature row (NaN: no visible track or track out of vocabulary)
"""
import math
import os
import time

import numpy as np
import pyarrow as pa
import pyarrow.parquet as pq
import torch
import torch.nn as nn

from dc.common import CANDS, DATA, FEATS, MODELS, Base, Queries, load_hidden, log, per_query, hm, real_ceiling

RETR = int(os.environ.get("NN_RETR", 1000))                    # own candidates per query (0: none)

NAME = os.environ.get("NN_NAME", "nnp1")
D = int(os.environ.get("NN_D", 256))
LAYERS = int(os.environ.get("NN_LAYERS", 4))
HEADS = 4
MINF = int(os.environ.get("NN_MINF", 3))
MINUTES = float(os.environ.get("NN_MINUTES", 35))
VER = os.environ.get("NN_VER", "v8")
SETS = os.environ.get("NN_SETS", "dev rr_train dev_uniform holdout test").split()
L, B, NPOS, NNEG, NCUT = 32, 512, 16, 16384, 4
LR, WARM = 1e-3, 500
UNK, PAD = 0, 1
RAND_SCEN = 5                                              # title+25rand
dev = torch.device("cuda" if torch.cuda.is_available() else "cpu")


class Tower(nn.Module):
    def __init__(self, V):
        super().__init__()
        self.emb = nn.Embedding(V, D, sparse=True)
        nn.init.normal_(self.emb.weight, std=0.05)
        self.pos = nn.Parameter(torch.zeros(L, D))
        self.mode = nn.Parameter(torch.zeros(2, D))
        layer = nn.TransformerEncoderLayer(D, HEADS, 4 * D, dropout=0.1, batch_first=True, norm_first=True)
        self.enc = nn.TransformerEncoder(layer, LAYERS, enable_nested_tensor=False)
        self.norm = nn.LayerNorm(D)
        self.out = nn.Linear(D, D)
        self.register_buffer("causal", torch.triu(torch.ones(L, L, dtype=torch.bool), 1))

    def forward(self, X, mode):
        """X: [n, L] vocabulary ids (PAD after the end). Returns [n, L, D]: state after each position."""
        h = self.emb(X) + self.mode[mode]
        if mode == 0:
            h = h + self.pos
        h = self.enc(h, mask=self.causal, src_key_padding_mask=X == PAD)
        return self.out(self.norm(h))


def build_vocab(base):
    keep = base.freq >= MINF
    vmap = np.zeros(base.n_items, np.int32)                # tid -> vocabulary id (UNK for rare tracks)
    vmap[keep] = np.arange(2, 2 + int(keep.sum()), dtype=np.int32)
    fv = np.ones(2 + int(keep.sum()), np.float64)
    fv[2:] = base.freq[keep]
    return vmap, fv


def to_vid(vmap, tid):
    tid = np.asarray(tid)
    ok = (tid >= 0) & (tid < len(vmap))
    return np.where(ok, vmap[np.clip(tid, 0, len(vmap) - 1)], UNK)


@torch.no_grad()
def encode_queries(model, vmap, q):
    """[n, D] vector of every query (zeros when it has no visible track) and the has-seed flag."""
    model.eval()
    ns = q.n_seeds()
    X = np.full((q.n, L), PAD, np.int64)
    last = np.zeros(q.n, np.int64)
    for i in range(q.n):
        s = to_vid(vmap, q.seeds(i))[-L:] if q.scen[i] != RAND_SCEN else to_vid(vmap, q.seeds(i))[:L]
        X[i, :len(s)] = s
        last[i] = max(len(s) - 1, 0)
    H = torch.zeros(q.n, D, device=dev)
    for mode in (0, 1):
        idx = np.where((ns > 0) & ((q.scen == RAND_SCEN) == bool(mode)))[0]
        for j in range(0, len(idx), 4096):
            b = idx[j:j + 4096]
            with torch.autocast("cuda", dtype=torch.bfloat16, enabled=dev.type == "cuda"):
                h = model(torch.from_numpy(X[b]).to(dev), mode)
            H[torch.from_numpy(b).to(dev)] = h[torch.arange(len(b), device=dev), torch.from_numpy(last[b]).to(dev)].float()
    return H, ns > 0


@torch.no_grad()
def score_rows(model, vmap, q, ptr, tid):
    H, has = encode_queries(model, vmap, q)
    r = np.repeat(np.arange(q.n), np.diff(ptr))
    v = to_vid(vmap, tid)
    out = np.empty(len(tid), np.float32)
    E = model.emb.weight
    for j in range(0, len(tid), 1_000_000):
        rr = torch.from_numpy(r[j:j + 1_000_000]).to(dev)
        vv = torch.from_numpy(v[j:j + 1_000_000].astype(np.int64)).to(dev)
        out[j:j + 1_000_000] = (H[rr] * E[vv]).sum(1).float().cpu().numpy()
    out[(v == UNK) | ~has[r]] = np.nan
    return out


@torch.no_grad()
def retrieve(model, vmap, q, top):
    """The model's own `top` best tracks of its whole vocabulary for every query with a visible track (seeds excluded).
    Returns (qid, tid, score) grouped by query, best first: the candidate-file contract."""
    H, has = encode_queries(model, vmap, q)
    vtid = np.full(model.emb.weight.shape[0], -1, np.int64)
    vtid[vmap[vmap > 0]] = np.where(vmap > 0)[0]
    E = model.emb.weight
    idx = np.where(has)[0]
    cq, ct, cs = [], [], []
    for j in range(0, len(idx), 512):
        b = idx[j:j + 512]
        S = H[torch.from_numpy(b).to(dev)] @ E.t()
        S[:, :2] = float("-inf")
        rr = np.concatenate([np.full(q.seed_ptr[i + 1] - q.seed_ptr[i], n) for n, i in enumerate(b)])
        vv = np.concatenate([to_vid(vmap, q.seeds(i)) for i in b]).astype(np.int64)
        S[torch.from_numpy(rr).to(dev), torch.from_numpy(vv).to(dev)] = float("-inf")
        v, t = torch.topk(S, top, dim=1)
        cq.append(np.repeat(q.qid[b], top))
        ct.append(vtid[t.cpu().numpy().ravel()].astype(np.int32))
        cs.append(v.float().cpu().numpy().ravel())
    return np.concatenate(cq), np.concatenate(ct), np.concatenate(cs)


def quick_eval(model, vmap, q, ptr, tid, hidden):
    """Score of the neural order alone over the candidate rows (NaN last): a sanity signal, not a selection metric."""
    s = score_rows(model, vmap, q, ptr, tid)
    r = np.repeat(np.arange(q.n), np.diff(ptr))
    o = np.lexsort((tid, -np.nan_to_num(s, nan=-1e9), r))
    nd, rc = per_query(ptr, tid[o], *hidden)
    m = q.n_seeds() > 0
    return hm(nd[m].mean(), rc[m].mean()), nd[m].mean(), rc[m].mean(), float(np.isnan(s).mean())


def main():
    torch.manual_seed(2026)
    base = Base("val")
    vmap, fv = build_vocab(base)
    V = len(fv)
    log(f"[{NAME}] base val: {base.n_rows:,} playlists, vocabulary {V:,} tracks (freq >= {MINF}), d={D}, {LAYERS} layers, device {dev}")
    seqv = torch.from_numpy(vmap[np.asarray(base.seq)]).to(dev)
    indptr = torch.from_numpy(base.indptr.astype(np.int64)).to(dev)
    lens = indptr[1:] - indptr[:-1]
    rows_ord = torch.nonzero((lens >= 6) & (lens <= 250)).squeeze(1)
    rows_rnd = torch.nonzero((lens >= 35) & (lens <= 250)).squeeze(1)
    nseq = len(seqv)
    corr = torch.from_numpy(0.75 * np.log(fv)).float().to(dev)
    negw = torch.from_numpy(fv ** 0.75).float().to(dev)
    negw[:2] = 0
    arL = torch.arange(L, device=dev)
    ar250 = torch.arange(250, device=dev)

    model = Tower(V).to(dev)
    opt_e = torch.optim.SparseAdam([model.emb.weight], lr=LR)
    opt_d = torch.optim.AdamW([p for n, p in model.named_parameters() if n != "emb.weight"], lr=LR, weight_decay=0.01)

    dq = Queries("dev")
    dk = np.load(FEATS / VER / "dev.keys.npz")
    dhid = load_hidden(dq)

    def batch_ordered():
        r = rows_ord[torch.randint(len(rows_ord), (B,), device=dev)]
        ln, st = lens[r], indptr[r]
        X = seqv[(st[:, None] + arL[None, :]).clamp(max=nseq - 1)].long()
        X[arL[None, :] >= ln[:, None]] = PAD
        kr = 1 + (torch.rand(B, device=dev) * torch.clamp(ln - 1, max=L).float()).long().clamp(max=L - 1)
        cuts = torch.stack([torch.full_like(kr, 1), torch.full_like(kr, 5), torch.full_like(kr, 10), kr], 1)      # [B, 4]
        cvalid = cuts <= ln[:, None] - 1
        span = (ln[:, None, None] - cuts[:, :, None]).clamp(min=1).float()
        ppos = (cuts[:, :, None] + (torch.rand(B, NCUT, NPOS, device=dev) * span).long()).clamp(max=250)
        ppos = torch.minimum(ppos, (ln[:, None, None] - 1).expand_as(ppos))
        P = seqv[(st[:, None, None] + ppos).clamp(max=nseq - 1)].long()
        return X, 0, cuts - 1, P, cvalid[:, :, None] & (P != UNK)

    def batch_random():
        r = rows_rnd[torch.randint(len(rows_rnd), (B,), device=dev)]
        ln, st = lens[r], indptr[r]
        keys = torch.rand(B, 250, device=dev)
        keys[ar250[None, :] >= ln[:, None]] = 2.0
        perm = keys.argsort(1)                                  # the first ln entries: a random order of the positions
        X = torch.full((B, L), PAD, dtype=torch.long, device=dev)
        X[:, :25] = seqv[st[:, None] + perm[:, :25]].long()
        j = (25 + (torch.rand(B, NPOS * NCUT, device=dev) * (ln[:, None] - 25).float()).long())
        j = torch.minimum(j, (ln[:, None] - 1).expand_as(j))
        P = seqv[st[:, None] + perm.gather(1, j)].long().view(B, NCUT, NPOS)
        cuts = torch.full((B, NCUT), 24, dtype=torch.long, device=dev)
        w = (P != UNK)
        w[:, 1:] = False                                        # one vector per playlist here: keep one group of positives
        return X, 1, cuts, P, w

    blk = (torch.arange(B, device=dev).repeat_interleave(NCUT)[:, None] * (NCUT * NPOS)
           + torch.arange(NCUT * NPOS, device=dev)[None, :])    # columns of the whole playlist block, per vector
    own = torch.arange(B * NCUT, device=dev)[:, None] * NPOS + torch.arange(NPOS, device=dev)[None, :]

    t0, step, ema = time.time(), 0, None
    est_total = None
    model.train()
    ckpt = MODELS / f"nn_{NAME}.pt"
    if os.environ.get("NN_LOAD") and ckpt.exists():            # reuse a trained model: scoring and retrieval only
        model.load_state_dict(torch.load(ckpt, map_location=dev))
        log(f"[{NAME}] loaded {ckpt}")
    while not (os.environ.get("NN_LOAD") and ckpt.exists()):
        el = (time.time() - t0) / 60
        if el >= MINUTES:
            break
        if step == 300:
            est_total = int(300 * MINUTES / max(el, 1e-6))
            log(f"[{NAME}] {300 / (el * 60):.1f} steps/s, about {est_total:,} steps in {MINUTES:.0f} min")
        prog = el / MINUTES
        lr = LR * min(1.0, (step + 1) / WARM) * (0.1 + 0.9 * 0.5 * (1 + math.cos(math.pi * prog)))
        for o in (opt_e, opt_d):
            for g in o.param_groups:
                g["lr"] = lr
        X, mode, cuts, P, w = batch_random() if step % 7 == 6 else batch_ordered()
        with torch.autocast("cuda", dtype=torch.bfloat16, enabled=dev.type == "cuda"):
            H = model(X, mode)
            R = H.gather(1, cuts[:, :, None].expand(-1, -1, D)).reshape(B * NCUT, D)
            pool = torch.cat([P.reshape(-1), torch.multinomial(negw, NNEG, replacement=True)])
            logits = R @ model.emb(pool).t()
        logits = logits.float() - corr[pool][None, :]
        s_pos = logits.gather(1, own)
        logits = logits.scatter(1, blk, float("-inf"))
        logits[:, :B * NCUT * NPOS][:, (pool[:B * NCUT * NPOS] == UNK)] = float("-inf")
        lse = torch.logsumexp(logits, 1, keepdim=True)
        wf = w.reshape(B * NCUT, NPOS).float()
        loss = ((torch.logaddexp(s_pos, lse) - s_pos) * wf).sum() / wf.sum().clamp(min=1)
        opt_e.zero_grad(set_to_none=True)
        opt_d.zero_grad(set_to_none=True)
        loss.backward()
        torch.nn.utils.clip_grad_norm_([p for n, p in model.named_parameters() if n != "emb.weight"], 1.0)
        opt_e.step()
        opt_d.step()
        ema = loss.item() if ema is None else 0.98 * ema + 0.02 * loss.item()
        step += 1
        if step % 2000 == 0 or step == 300:
            sc, nd, rc, nan = quick_eval(model, vmap, dq, dk["ptr"], dk["tid"], dhid)
            log(f"[{NAME}] step {step:,} ({el:.0f} min) loss {ema:.3f} lr {lr:.5f} · dev, neural order alone over the candidates: "
                f"score {sc:.4f} ndcg {nd:.4f} recall {rc:.4f} (rows without score {nan:.2f})")
            model.train()

    if not os.environ.get("NN_LOAD"):
        MODELS.mkdir(parents=True, exist_ok=True)
        torch.save(model.state_dict(), ckpt)
        log(f"[{NAME}] model saved after {step:,} steps")
    out = DATA / "nn" / NAME
    out.mkdir(parents=True, exist_ok=True)
    if RETR:                                                   # the model as a candidate generator (whole vocabulary)
        (CANDS / NAME).mkdir(parents=True, exist_ok=True)
        for s in SETS:
            q = Queries(s)
            cq, ct, cs = retrieve(model, vmap, q, RETR)
            pq.write_table(pa.table({"qid": cq, "tid": ct, "score": cs}), CANDS / NAME / f"{s}.parquet", compression="zstd")
            msg = f"[{NAME}] {s}: {len(cq):,} own candidates ({RETR} per query with a visible track)"
            if s == "dev":
                cptr = np.zeros(q.n + 1, np.int64)
                np.cumsum(np.bincount(q.index_of(cq), minlength=q.n), out=cptr[1:])
                ceil = real_ceiling([(cptr, ct)], *dhid, Ns=(50, 300, 500, RETR))
                msg += " · real ceiling of its own candidates " + " ".join(f"@{n} {c.mean():.4f}" for n, c in ceil.items())
            log(msg)
    for s in SETS:
        q = Queries(s)
        k = np.load(FEATS / VER / f"{s}.keys.npz")
        assert len(k["ptr"]) - 1 == q.n and (k["qid"] == q.qid).all()
        sc = score_rows(model, vmap, q, k["ptr"], k["tid"])
        np.save(out / f"{s}.npy", sc)
        log(f"[{NAME}] {s}: {len(sc):,} rows scored, {np.isnan(sc).mean():.3f} without score")
    sc, nd, rc, nan = quick_eval(model, vmap, dq, dk["ptr"], dk["tid"], dhid)
    log(f"[{NAME}] final, {step:,} steps · dev neural order alone: score {sc:.4f} ndcg {nd:.4f} recall {rc:.4f}")


if __name__ == "__main__":
    main()
