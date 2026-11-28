"""Temporary SSH/rsync relay between the team's Modal volume and the team's GPU machine (which can only make
outbound connections and holds no Modal credential).

A container mounts the volume and runs sshd behind a Modal TCP tunnel. Authentication is by public key only: the key
pair is generated ON the GPU machine, only its public half is passed here; the relay's host key is published in
/out/relay.txt so that the client can pin it. Nothing secret travels. The relay commits the volume every minute
(so files pushed to /vol/out reach the laptop) and stops when /vol/out/relay.stop appears or after `hours`.
  uv run --with modal modal run --detach dc/modal_relay.py --pubkey-file <client public key> [--hours 14]
  ->  /out/relay.txt on the volume:  host port, then the relay's public host key
"""
import subprocess
import time

import modal

app = modal.App("deezcovery-relay")
vol = modal.Volume.from_name("deezcovery-dc")
image = modal.Image.debian_slim(python_version="3.12").apt_install("openssh-server", "rsync")


@app.function(image=image, volumes={"/vol": vol}, cpu=1, memory=2048, timeout=16 * 3600)   # small: Modal budget is capped
def relay(pubkey: str, hours: float = 14.0):
    import os
    os.makedirs("/run/sshd", exist_ok=True)
    os.makedirs("/root/.ssh", exist_ok=True)
    with open("/root/.ssh/authorized_keys", "w") as f:
        f.write(pubkey.strip() + "\n")
    os.chmod("/root/.ssh", 0o700)
    os.chmod("/root/.ssh/authorized_keys", 0o600)
    subprocess.run(["ssh-keygen", "-A"], check=True)
    host_pub = open("/etc/ssh/ssh_host_ed25519_key.pub").read().split()[:2]
    sshd = subprocess.Popen(["/usr/sbin/sshd", "-D", "-e", "-p", "2222", "-o", "PasswordAuthentication=no",
                             "-o", "KbdInteractiveAuthentication=no", "-o", "PermitRootLogin=prohibit-password",
                             "-o", "MaxStartups=64", "-o", "MaxSessions=64"])
    os.makedirs("/vol/out", exist_ok=True)
    if os.path.exists("/vol/out/relay.stop"):
        os.remove("/vol/out/relay.stop")
    with modal.forward(2222, unencrypted=True) as tunnel:
        host, port = tunnel.tcp_socket
        with open("/vol/out/relay.txt", "w") as f:
            f.write(f"{host} {port}\n{' '.join(host_pub)}\n")
        vol.commit()
        print("relay up", host, port, flush=True)
        end = time.time() + hours * 3600
        while time.time() < end and sshd.poll() is None and not os.path.exists("/vol/out/relay.stop"):
            time.sleep(30)
            for op in (vol.commit, vol.reload):              # push what was received, then see what others wrote
                try:                                         # (reload is refused while a transfer holds files open)
                    op()
                except Exception as e:
                    print(op.__name__, type(e).__name__, flush=True)
    sshd.terminate()
    vol.commit()
    print("relay down", flush=True)


@app.local_entrypoint()
def main(pubkey_file: str, hours: float = 14.0):
    call = relay.spawn(open(pubkey_file).read(), hours)
    print("spawned relay", call.object_id)
