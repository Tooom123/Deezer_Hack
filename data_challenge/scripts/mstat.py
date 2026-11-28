"""State of a spawned Modal call:  uv run --with modal python scripts/mstat.py <fc-id> [wait seconds]"""
import sys

import modal

fc = modal.FunctionCall.from_id(sys.argv[1])
try:
    print("finished, exit code:", fc.get(timeout=float(sys.argv[2]) if len(sys.argv) > 2 else 5))
except TimeoutError:
    print("still running or queued")
except Exception as e:
    print("failed:", type(e).__name__, str(e)[:1500])
