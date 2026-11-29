"""Compare title-only runs on HOLDOUT scenario 0 (scout): python -m dc.scout_tbeval <ref run> <run> [<run> ...]
Opens holdout once (logged by load_hidden). Reports per run the scenario score, the paired bootstrap against the ref, and
the implied change of the total score (scenario delta x share of title-only queries)."""
import sys

import numpy as np

from dc.common import Queries, hm, load_hidden, load_run, log, paired_bootstrap, per_query

ref, runs = sys.argv[1], sys.argv[2:]
q = Queries("holdout")
idx = np.flatnonzero(q.scen == 0)
hp, ht = load_hidden(q, reason=f"éclaireur : « titre seul » réentraîné sur dev + dev_uniform ({', '.join(runs)}) contre {ref}, point de 10 h 40")
hl = hp[idx + 1] - hp[idx]
hptr = np.r_[0, np.cumsum(hl)]
hflat = np.concatenate([ht[hp[i]:hp[i + 1]] for i in idx])


def score(run):
    ptr, tid = load_run(run, q)
    tops = [tid[ptr[i]:ptr[i + 1]][:50] for i in idx]
    lens = np.array([len(t) for t in tops])
    return per_query(np.r_[0, np.cumsum(lens)], np.concatenate(tops), hptr, hflat), lens.min()


r0, m0 = score(ref)
log(f"[holdout title_only, {len(idx)} queries] {ref}: {hm(r0[0].mean(), r0[1].mean()):.4f} (min list {m0})")
for r in runs:
    x, m = score(r)
    o, lo, hi, p = paired_bootstrap(r0, x, np.zeros(len(idx), int))
    log(f"   {r}: {hm(x[0].mean(), x[1].mean()):.4f} (min list {m}) · vs {ref} {o:+.4f} [{lo:+.4f}, {hi:+.4f}] P(>0) {p:.2f} "
        f"· total ≈ {o * len(idx) / q.n:+.5f}")
log("SC_TBEVAL DONE")
