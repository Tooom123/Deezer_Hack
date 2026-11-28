"""Compose a run from two runs by scenario: take run A, except for the listed scenarios taken from run B.

  uv run python -m dc.compose_run <out> <run A> <run B> <scenario,...> [--sets dev dev_uniform ...]
Example: the re-ranker everywhere except `title_only`, where the reference (exact-title counts) is kept.
"""
import argparse

from dc.common import SCEN_ID, Queries, load_run, log, write_run

ap = argparse.ArgumentParser()
ap.add_argument("out"); ap.add_argument("a"); ap.add_argument("b"); ap.add_argument("scens")
ap.add_argument("--sets", nargs="*", default=["dev", "dev_uniform"])
a = ap.parse_args()
use_b = {SCEN_ID[s] for s in a.scens.split(",")}
for s in a.sets:
    q = Queries(s)
    pa_, ta = load_run(a.a, q)
    pb, tb = load_run(a.b, q)
    tops = [tb[pb[i]:pb[i + 1]] if q.scen[i] in use_b else ta[pa_[i]:pa_[i + 1]] for i in range(q.n)]
    write_run(a.out, q, tops)
    log(f"[{a.out}] {s}: {sum(q.scen[i] in use_b for i in range(q.n)):,} queries from `{a.b}`, the rest from `{a.a}`")
