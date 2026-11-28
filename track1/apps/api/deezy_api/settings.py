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
    tts: Literal["browser", "gradium", "elevenlabs"] = "browser"
    stt: Literal["browser", "text", "gradium"] = "browser"
    llm: Literal["rules", "ollama", "anthropic", "openai", "mistral"] = "rules"
    hr: Literal["ble", "sim"] = "ble"
    motion: Literal["device", "sim"] = "device"

    # Lecteur SDK : durée jouée par titre en secondes (0 = titre complet, par défaut)
    sdk_track_seconds: float = 0.0
    deezer_client_id: str = ""
    deezer_app_id: str = ""
    # Hybride : ElevenLabs pour la voix du DJ (TTS=elevenlabs), Gradium pour l'écoute et en secours
    elevenlabs_api_key: str = ""
    elevenlabs_voice_id_fr: str = ""
    elevenlabs_voice_id_pt: str = ""
    elevenlabs_model: str = "eleven_v4"
    gradium_api_key: str = ""
    # Voix du DJ : meilleure prise sur N (Gradium varie d'une prise à l'autre) et cache disque
    dj_takes: int = 3
    dj_takes_cache: bool = True
    gradium_voice_id_fr: str = ""
    gradium_voice_id_pt: str = ""
    anthropic_api_key: str = ""
    anthropic_model: str = "claude-haiku-5-5"
    # LLM=ollama : petit modèle open source local, gratuit (ollama pull qwen2.5:1.5b)
    ollama_url: str = "http://localhost:11434"
    ollama_model: str = "qwen2.5:1.5b"
    openai_api_key: str = ""
    openai_model: str = "gpt-4o-mini"
    mistral_api_key: str = ""
    mistral_model: str = "mistral-small-latest"

    public_url: str = ""
    edge_port: int = 8080
    edge_https_port: int = 8443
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
            return url if url and _host_resolves(url) else None
        return None

    def lan_url(self) -> str | None:
        """Adresse de la machine sur le réseau local (proxy unique) : repli pour le QR code."""
        import socket

        try:
            with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
                s.connect(("192.0.2.1", 9))  # aucun paquet envoyé : choisit l'interface sortante
                ip = s.getsockname()[0]
        except OSError:
            return None
        if ip.startswith("127."):
            return None
        # HTTPS local disponible (scripts/https-local.sh) : l'iPhone y autorise l'accéléromètre
        if (REPO_ROOT / "certs" / "local.pem").exists():
            return f"https://{ip}:{self.edge_https_port}"
        return f"http://{ip}:{self.edge_port}"

    def reachable_url(self) -> str | None:
        """URL que les téléphones peuvent joindre : PUBLIC_URL, tunnel, sinon réseau local.

        Le réseau local suffit pour rejoindre la soirée ; le tunnel HTTPS reste conseillé
        (l'iPhone n'autorise l'accéléromètre qu'en HTTPS).
        """
        return self.public_url.strip() or self.tunnel_url() or self.lan_url()


_RESOLVE_TTL_S = 30.0
_resolved: dict[str, tuple[float, bool]] = {}


def _host_resolves(url: str) -> bool:
    """Un tunnel arrêté laisse son URL dans data/.tunnel_url : son nom ne se résout plus."""
    import socket
    import time
    from urllib.parse import urlparse

    host = urlparse(url).hostname
    if not host:
        return False
    now = time.monotonic()
    hit = _resolved.get(host)
    if hit and now - hit[0] < _RESOLVE_TTL_S:
        return hit[1]
    try:
        socket.getaddrinfo(host, 443)
        ok = True
    except OSError:
        ok = False
    _resolved[host] = (now, ok)
    return ok


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
