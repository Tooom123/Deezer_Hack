from __future__ import annotations

import os
import tempfile
from pathlib import Path

import pytest

# Base SQLite jetable et aucun accès réseau pendant les tests.
_tmp = Path(tempfile.mkdtemp(prefix="deezy-test-"))
os.environ.setdefault("DB_PATH", str(_tmp / "test.db"))
os.environ.setdefault("OFFLINE", "1")
os.environ.setdefault("CATALOG", "fixtures")
os.environ.setdefault("DEMO_MODE", "1")

# Adaptateurs factices forcés : le .env local (clés Gradium / Anthropic) ne doit jamais
# déclencher d'appel réseau pendant les tests. Les variables d'environnement priment sur .env.
for _key, _value in {
    "TTS": "browser",
    "STT": "browser",
    "LLM": "rules",
    "PLAYER": "preview",
    "GRADIUM_API_KEY": "",
    "ANTHROPIC_API_KEY": "",
    "ELEVENLABS_API_KEY": "",
    "DJ_TAKES": "1",
    "DJ_TAKES_CACHE": "0",
}.items():
    os.environ[_key] = _value


@pytest.fixture(autouse=True)
def _isolated_data_dirs(monkeypatch: pytest.MonkeyPatch) -> None:
    """Bilans et photos écrits pendant les tests : dans un dossier jetable, jamais dans ``data/``.

    Depuis les souvenirs, toute soirée avec un invité réel archive son bilan à l'arrêt.
    """
    from deezy_api import routes_memories
    from deezy_api.services import replay

    monkeypatch.setattr(replay, "REPLAYS_DIR", _tmp / "replays")
    monkeypatch.setattr(routes_memories, "PHOTOS_DIR", _tmp / "photos")
