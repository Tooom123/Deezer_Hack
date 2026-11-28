"""Configuration (variables d'environnement / .env à la racine du dépôt)."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

REPO_ROOT = Path(__file__).resolve().parents[3]
DATA_DIR = REPO_ROOT / "data"
CACHE_DIR = DATA_DIR / "cache"
SESSIONS_DIR = DATA_DIR / "sessions"
API_DIR = REPO_ROOT / "apps" / "api"
SCENARIOS_DIR = API_DIR / "scenarios"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(REPO_ROOT / ".env",), env_file_encoding="utf-8", extra="ignore"
    )

    catalog: Literal["deezer_public", "fixtures"] = "deezer_public"
    player: Literal["preview", "sdk"] = "preview"
    tts: Literal["browser", "gradium"] = "browser"
    stt: Literal["browser", "text", "gradium"] = "browser"
    llm: Literal["rules", "anthropic", "openai", "mistral"] = "rules"
    hr: Literal["ble", "sim"] = "ble"
    motion: Literal["device", "sim"] = "device"

    # Lecteur SDK : durée jouée par titre en secondes (0 = titre complet ; 90 s pour la démo)
    sdk_track_seconds: float = 90.0
    deezer_client_id: str = ""
    deezer_app_id: str = ""
    gradium_api_key: str = ""
    gradium_voice_id_fr: str = ""
    gradium_voice_id_pt: str = ""
    anthropic_api_key: str = ""
    anthropic_model: str = "claude-haiku-5-5"
    openai_api_key: str = ""
    openai_model: str = "gpt-4o-mini"
    mistral_api_key: str = ""
    mistral_model: str = "mistral-small-latest"

    public_url: str = ""
    demo_mode: bool = True
    party_curve_minutes: float = 30.0
    log_level: str = "INFO"
    db_path: str = str(DATA_DIR / "deezy.db")
    # Accélère les tests : pas d'accès réseau au catalogue
    offline: bool = False

    def tunnel_url(self) -> str | None:
        f = DATA_DIR / ".tunnel_url"
        if f.exists():
            url = f.read_text(encoding="utf-8").strip()
            return url or None
        return None

    def reachable_url(self) -> str | None:
        return self.public_url.strip() or self.tunnel_url()


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
