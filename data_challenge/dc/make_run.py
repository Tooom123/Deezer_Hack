"""Turn a candidate file into a final top-50 run, padded like the submitted pipeline.

Top 50 of the main candidates, then the fill generators in order (default: exact-title counts), then base popularity.
  uv run python -m dc.make_run <run name> <cands name> [--fill title_exact] [--sets dev dev_uniform ...]
"""
import argparse

import numpy as np

from dc.common import ALL_SETS, Base, Queries, load_cands, log, mode_of, write_run


def pad_tops(q, ptr, tid, fills, pop):
    """fills: list of (ptr, tid). Returns one array of exactly 50 tids per query (fewer only if everything runs dry)."""
    tops = []
    n_padded = 0
    for i in range(q.n):
        top = tid[ptr[i]:min(ptr[i + 1], ptr[i] + 50)]
        if len(top) < 50:
            n_padded += 1
            res = top.tolist()
            have = set(res) | set(q.seeds(i).tolist())
            for src in [f[1][f[0][i]:f[0][i + 1]] for f in fills] + [pop]:
                for c in src.tolist():
                    if c not in have:
                        res.append(c); have.add(c)
                        if len(res) == 50:
                            break
                if len(res) == 50:
                    break
            top = np.asarray(res, np.int32)
        tops.append(top)
    return tops, n_padded


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("run")
    ap.add_argument("cands")
    ap.add_argument("--fill", nargs="*", default=["title_exact"])
    ap.add_argument("--sets", nargs="*", default=list(ALL_SETS))
    a = ap.parse_args()
    pops = {}
    for s in a.sets:
        q = Queries(s)
        mode = mode_of(s)
        if mode not in pops:
            pops[mode] = Base(mode).pop_order(400)
        ptr, tid, _ = load_cands(a.cands, q, n=50)
        fills = [load_cands(f, q)[:2] for f in a.fill]
        tops, n_padded = pad_tops(q, ptr, tid, fills, pops[mode])
        write_run(a.run, q, tops)
        short = sum(len(t) < 50 for t in tops)
        log(f"[{a.run}] {s}: {q.n:,} queries, {n_padded:,} padded, {short} still short of 50")


if __name__ == "__main__":
    main()
