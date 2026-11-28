"""Spawn a job on the DEPLOYED Modal app (survives the end of this process).
  uv run --with modal python scripts/mspawn.py <script.sh> [--gpu]      (after `modal deploy dc/modal_pipe.py`)
"""
import sys

import modal

script = sys.argv[1]
fn = modal.Function.from_name("deezcovery-pipe", "gpu_job" if "--gpu" in sys.argv else "small_job" if "--small" in sys.argv else "cpu_job")
name = script.split("/")[-1].replace(".sh", "")
call = fn.spawn(open(script).read(), name)
print("spawned", name, call.object_id)
