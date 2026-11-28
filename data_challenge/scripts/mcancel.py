"""Cancel spawned Modal calls:  uv run --with modal python scripts/mcancel.py <fc-id> [<fc-id> ...]"""
import sys

import modal

for i in sys.argv[1:]:
    try:
        modal.FunctionCall.from_id(i).cancel()
        print("cancelled", i)
    except Exception as e:
        print("could not cancel", i, type(e).__name__, str(e)[:200])
