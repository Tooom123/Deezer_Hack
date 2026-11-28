"""Description des adaptateurs actifs (affichée dans la Console « État du système »)."""

from __future__ import annotations

from ..protocol import AdapterInfo
from ..settings import Settings

_ollama_cache: dict[str, tuple[float, bool]] = {}


def ollama_ready(url: str, model: str) -> bool:
    """Ollama répond et le modèle est installé (vérifié au plus toutes les 30 s)."""
    import time

    import httpx

    key = f"{url}|{model}"
    hit = _ollama_cache.get(key)
    if hit and time.monotonic() - hit[0] < 30:
        return hit[1]
    try:
        tags = httpx.get(f"{url.rstrip('/')}/api/tags", timeout=0.5).json().get("models", [])
        ok = any(m.get("name") == model or m.get("model") == model for m in tags)
    except Exception:
        ok = False
    _ollama_cache[key] = (time.monotonic(), ok)
    return ok


def describe(s: Settings) -> list[AdapterInfo]:
    def info(name: str, impl: str, mock: bool, ready: bool = True, note: str = "") -> AdapterInfo:
        return AdapterInfo(name=name, impl=impl, mock=mock, ready=ready, note=note)

    return [
        info(
            "catalog",
            s.catalog,
            s.catalog == "fixtures",
            note="API publique Deezer, cache disque"
            if s.catalog == "deezer_public"
            else "hors ligne",
        ),
        info(
            "player",
            s.player,
            s.player == "preview",
            ready=s.player == "preview" or bool(s.deezer_client_id and s.deezer_app_id),
            note="extraits 30 s WebAudio"
            if s.player == "preview"
            else "SDK Deezer, titres complets (connexion sur http://localhost:3000)",
        ),
        info(
            "tts",
            s.tts,
            s.tts == "browser",
            ready=s.tts == "browser"
            or bool(s.elevenlabs_api_key if s.tts == "elevenlabs" else s.gradium_api_key),
            note={
                "browser": "speechSynthesis du navigateur",
                "gradium": "Gradium (meilleure prise sur 3)",
                "elevenlabs": "ElevenLabs v4 (secours Gradium)",
            }[s.tts],
        ),
        info(
            "stt",
            s.stt,
            s.stt != "gradium",
            ready=s.stt != "gradium" or bool(s.gradium_api_key),
            note={"browser": "Web Speech API", "text": "saisie texte", "gradium": "Gradium ASR"}[
                s.stt
            ],
        ),
        info(
            "llm",
            s.llm,
            s.llm == "rules",
            ready=s.llm == "rules"
            or bool(
                {
                    "ollama": ollama_ready(s.ollama_url, s.ollama_model),
                    "anthropic": True,  # clé .env ou profil `ant auth login`
                    "openai": s.openai_api_key,
                    "mistral": s.mistral_api_key,
                }.get(s.llm)
            ),
            note="regex + gabarits"
            if s.llm == "rules"
            else f"local {s.ollama_model} (gratuit)"
            if s.llm == "ollama"
            else s.llm,
        ),
        info("hr", s.hr, s.hr == "sim", note="Web Bluetooth 0x180D" if s.hr == "ble" else "simulé"),
        info(
            "motion",
            s.motion,
            s.motion == "sim",
            note="DeviceMotionEvent 20 Hz" if s.motion == "device" else "simulé",
        ),
    ]
