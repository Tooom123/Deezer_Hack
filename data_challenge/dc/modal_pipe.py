"""Run pipeline steps on Modal (big RAM, many cores, optional GPU) with the repo code and a private data volume.

The volume `deezcovery-dc` holds /seed (compact inputs pushed by scripts/modal_seed.sh), /data (the whole data/ tree
of the pipeline, persistent) and /out (what comes back: predictions, runs, logs).
  uv run --with modal modal run --detach dc/modal_pipe.py --script scripts/modal_stage1.sh [--gpu] [--name stage1]
      [--code-file ~/.dc_download_code]   (organisers' download code, read locally, passed as DL_CODE, never logged)
The script runs with bash from data_challenge/ (PYTHONPATH=., DC_PROCS = number of cores); its output goes to
/out/<name>.log on the volume (flushed every minute) and to `modal app logs deezcovery-pipe`.
"""
import subprocess
import threading
import time

import modal

app = modal.App("deezcovery-pipe")
vol = modal.Volume.from_name("deezcovery-dc", create_if_missing=True)
_base = (modal.Image.debian_slim(python_version="3.12")
         .apt_install("libgomp1")
         .pip_install("numpy==2.5.5", "scipy==1.18.1", "pyarrow==26.0.1", "polars==2.2.0", "duckdb==2.0.1",
                      "numba==0.68.1", "scikit-learn==1.9.1", "lightgbm==4.7.0", "catboost==1.2.10",
                      "xgboost==3.4.1", "faiss-cpu==1.16.0"))


def _code(img):
    return (img.add_local_dir("dc", "/root/Deezer_Hack/data_challenge/dc", ignore=["__pycache__"])
            .add_local_dir("scripts", "/root/Deezer_Hack/data_challenge/scripts")
            .add_local_file("evaluate.py", "/root/Deezer_Hack/data_challenge/evaluate.py"))


image = _code(_base)
image_gpu = _code(_base.pip_install("torch"))               # GPU jobs only (dc.nn_prefix)
CORES = 32


def _run(script_text, name, code=""):
    import os
    os.makedirs("/vol/data", exist_ok=True)
    os.makedirs("/vol/out", exist_ok=True)
    if not os.path.exists("/root/Deezer_Hack/data"):
        os.symlink("/vol/data", "/root/Deezer_Hack/data")
    env = dict(os.environ, PYTHONPATH="/root/Deezer_Hack/data_challenge", PYTHONUNBUFFERED="1",
               DC_PROCS=str(os.cpu_count() or CORES), DL_CODE=code)
    log_path = f"/vol/out/{name}.log"
    stop = threading.Event()

    def committer():
        while not stop.wait(60):
            try:
                vol.commit()
            except Exception:
                pass
    threading.Thread(target=committer, daemon=True).start()
    t0 = time.time()
    with open(log_path, "a") as log:
        log.write(f"\n===== {name} started {time.strftime('%H:%M:%S')} UTC\n"); log.flush()
        p = subprocess.Popen(["bash", "-c", script_text], cwd="/root/Deezer_Hack/data_challenge", env=env,
                             stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        for line in p.stdout:
            print(line, end="", flush=True)
            log.write(line); log.flush()
        rc = p.wait()
        log.write(f"===== {name} exit {rc} after {time.time() - t0:.0f} s\n")
    stop.set()
    vol.commit()
    return rc


@app.function(image=image, volumes={"/vol": vol}, cpu=2, memory=4096, timeout=900)
def small_job(script_text, name, code=""):
    return _run(script_text, name, code)


@app.function(image=image, volumes={"/vol": vol}, cpu=16, memory=65536, timeout=6 * 3600)
def cpu_job(script_text, name, code=""):
    return _run(script_text, name, code)


@app.function(image=image_gpu, volumes={"/vol": vol}, gpu="L40S", cpu=16, memory=131072, timeout=6 * 3600)
def gpu_job(script_text, name, code=""):
    return _run(script_text, name, code)


@app.local_entrypoint()
def main(script: str, name: str = "", gpu: bool = False, code_file: str = ""):
    text = open(script).read()
    name = name or script.split("/")[-1].replace(".sh", "")
    code = open(code_file).read().strip() if code_file else ""
    fn = gpu_job if gpu else cpu_job
    call = fn.spawn(text, name, code)
    print("spawned", name, call.object_id)
