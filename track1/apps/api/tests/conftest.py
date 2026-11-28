from __future__ import annotations

import os
import tempfile
from pathlib import Path

# Base SQLite jetable et aucun accès réseau pendant les tests.
_tmp = Path(tempfile.mkdtemp(prefix="deezy-test-"))
os.environ.setdefault("DB_PATH", str(_tmp / "test.db"))
os.environ.setdefault("OFFLINE", "1")
os.environ.setdefault("CATALOG", "fixtures")
os.environ.setdefault("DEMO_MODE", "1")
