import sys
from collections import Counter
import pyarrow.parquet as pq

for path in sys.argv[1:]:
    t = pq.read_table(path)
    print("==", path.split("/")[-1], t.num_rows, "rows")
    print(t.schema)
    rows = t.to_pylist()
    c = Counter()
    for r in rows:
        title = bool((r.get("title") or "").strip())
        n = len(r.get("tracks") or [])
        c[(title, n)] += 1
    for k, v in sorted(c.items(), key=lambda kv: -kv[1])[:15]:
        print("  title=%s seeds=%d -> %d" % (k[0], k[1], v))
    other = {k: type(v).__name__ for k, v in rows[0].items()}
    print("  first row keys:", other)
    for r in rows[:3]:
        print("  ", {k: (v[:2] if isinstance(v, list) else v) for k, v in r.items()})
    dup = sum(1 for r in rows if len(set(r.get("tracks") or [])) != len(r.get("tracks") or []))
    print("  playlists with duplicate seeds:", dup)
    titles = [r["title"] for r in rows if (r.get("title") or "").strip()]
    print("  sample titles:", titles[:25])
    print("  distinct titles:", len(set(titles)), "of", len(titles))
