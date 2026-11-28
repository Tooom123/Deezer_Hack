"""Validate a submission CSV against the real test input, with the official checks.

Reuses `predictions()` from the organisers' evaluate.py, so a CSV that passes here passes the same
format rules as the server: exact header, ranks 1..50 without duplicates, 50 distinct tracks per
playlist, no visible track proposed, every test playlist present, no unknown playlist.

Usage (from the repo root):
  uv run --with pyarrow python data_challenge/validate_submission.py data_challenge/submissions/<file>.csv
"""
import sys
from pathlib import Path

import pyarrow.parquet as pq

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import evaluate  # noqa: E402  (official script, same folder)

TEST_DIR = HERE.parent / "data" / "playlists" / "test-input"


def load(name):
    rows = pq.read_table(TEST_DIR / name, columns=["playlist_id", "tracks"]).to_pylist()
    return {r["playlist_id"]: set(r["tracks"] or []) for r in rows}


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    path = Path(sys.argv[1])
    test = load("playlists_test_input-000000000000.parquet")
    controls_file = TEST_DIR / "playlists_test_input-controls-v1.parquet"
    controls = load(controls_file.name) if controls_file.exists() else {}
    try:
        rows = evaluate.predictions(path, {k: (v,) for k, v in test.items()}, optional=controls)
    except (evaluate.InvalidData, OSError) as error:
        sys.exit(f"INVALID: {error}")
    scored = sum(1 for k in rows if k in test)
    extra = len(rows) - scored
    print(f"OK: {path.name} · {scored} test playlists · {extra} control playlists · "
          f"{sum(len(v) for v in rows.values())} rows · {path.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
