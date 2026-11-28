"""Validation harness v2.

  uv run python -m dc.harness score <run> [--vs <reference run>] [--sets dev dev_uniform]
      score, NDCG@50, Recall@50 per scenario and overall; with --vs, the paired bootstrap (1,000 resamples of the
      same playlists, stratified by scenario) of the score gap: a gain is real when the 90 % interval excludes 0.
  uv run python -m dc.harness ceiling <gen> [<gen> ...] [--sets dev]
      real ceiling of a perfect re-ranker: mean of min(50, hidden among the top-N candidates) / hidden, for every
      generator and for their union.
  uv run python -m dc.harness holdout <run> --vs <reference run> --reason "<frozen finalist>"
      the single holdout opening of a frozen finalist (logged in submissions/HOLDOUT.md).
"""
import argparse

import numpy as np

from dc.common import SCEN_NAMES, Queries, load_cands, load_hidden, load_run, paired_bootstrap, per_query, real_ceiling, summary


def table(title, summ, ref=None):
    print(f"\n{title}")
    print(f"  {'scenario':13s} {'n':>6s} {'score':>7s} {'ndcg':>7s} {'recall':>7s}" + ("   Δscore   Δndcg  Δrecall" if ref else ""))
    for name in SCEN_NAMES + ["ALL"]:
        if name not in summ:
            continue
        n, h, nd, rc = summ[name]
        line = f"  {name:13s} {n:6d} {h:7.4f} {nd:7.4f} {rc:7.4f}"
        if ref:
            _, h0, nd0, rc0 = ref[name]
            line += f"  {h - h0:+7.4f} {nd - nd0:+7.4f} {rc - rc0:+7.4f}"
        print(line)


def score(run, vs, sets, reason=None):
    out = {}
    for s in sets:
        q = Queries(s)
        hptr, htid = load_hidden(q, reason)
        nd, rc = per_query(*load_run(run, q), hptr, htid)
        summ = summary(nd, rc, q.scen)
        if vs:
            nd0, rc0 = per_query(*load_run(vs, q), hptr, htid)
            ref = summary(nd0, rc0, q.scen)
            table(f"[{s}] reference `{vs}`", ref)
            table(f"[{s}] `{run}` vs `{vs}`", summ, ref)
            obs, lo, hi, p = paired_bootstrap((nd0, rc0), (nd, rc), q.scen)
            verdict = "REAL GAIN" if lo > 0 else ("REAL LOSS" if hi < 0 else "not significant")
            print(f"  paired bootstrap Δscore = {obs:+.4f}, 90 % interval [{lo:+.4f}, {hi:+.4f}], P(Δ>0) = {p:.3f}  ->  {verdict}")
            for i, name in enumerate(SCEN_NAMES):
                m = q.scen == i
                if m.sum() >= 50:
                    o, l, h, _ = paired_bootstrap((nd0[m], rc0[m]), (nd[m], rc[m]), q.scen[m])
                    print(f"    {name:13s} Δ = {o:+.4f} [{l:+.4f}, {h:+.4f}]")
            out[s] = (summ, ref, (obs, lo, hi, p))
        else:
            table(f"[{s}] `{run}`", summ)
            out[s] = (summ, None, None)
    return out


def ceiling(gens, sets, Ns=(50, 300, 500, 1000)):
    for s in sets:
        q = Queries(s)
        hptr, htid = load_hidden(q)
        lists = {g: load_cands(g, q)[:2] for g in gens}
        groups = [(g, [lists[g]]) for g in gens] + ([("UNION", list(lists.values()))] if len(gens) > 1 else [])
        for label, ls in groups:
            ceil = real_ceiling(ls, hptr, htid, Ns)
            print(f"\n[{s}] real ceiling of `{label}` (recall@50 of a perfect re-ranker over the top-N candidates)")
            print(f"  {'scenario':13s} {'n':>6s} " + " ".join(f"{'@' + str(N):>7s}" for N in Ns))
            for i, name in enumerate(SCEN_NAMES + ["ALL"]):
                m = (q.scen == i) if name != "ALL" else np.ones(q.n, bool)
                if m.any():
                    print(f"  {name:13s} {m.sum():6d} " + " ".join(f"{ceil[N][m].mean():7.4f}" for N in Ns))


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("score"); p.add_argument("run"); p.add_argument("--vs"); p.add_argument("--sets", nargs="*", default=["dev", "dev_uniform"])
    p = sub.add_parser("ceiling"); p.add_argument("gens", nargs="+"); p.add_argument("--sets", nargs="*", default=["dev"])
    p = sub.add_parser("holdout"); p.add_argument("run"); p.add_argument("--vs", required=True); p.add_argument("--reason", required=True)
    a = ap.parse_args()
    if a.cmd == "score":
        if set(a.sets) & {"holdout", "lock"}:
            ap.error("holdout and lock are opened with the `holdout` command only")
        score(a.run, a.vs, a.sets)
    elif a.cmd == "ceiling":
        if set(a.sets) & {"holdout", "lock"}:
            ap.error("no ceiling on holdout or lock")
        ceiling(a.gens, a.sets)
    else:
        score(a.run, a.vs, ["holdout"], reason=f"`{a.run}` contre `{a.vs}` — {a.reason}")


if __name__ == "__main__":
    main()
