"""Replace the head of submissions/LOG.md (everything before « ## Décisions en attente ») by submissions/HEAD.md.

  python3 data_challenge/scripts/log_head.py        (from the repo root; standard library only)
The head holds « À ton réveil » and « Meilleur CSV à déposer »; it is rewritten at every validated finalist.
"""
import io
from pathlib import Path

d = Path(__file__).resolve().parents[1] / "submissions"
log = io.open(d / "LOG.md", encoding="utf-8").read()
head = io.open(d / "HEAD.md", encoding="utf-8").read().rstrip("\n") + "\n\n"
i = log.index("## Décisions en attente")
io.open(d / "LOG.md", "w", encoding="utf-8", newline="\n").write(head + log[i:])
print("LOG.md head updated:", head.splitlines()[2])
