"""Description des adaptateurs actifs (affichée dans la Console « État du système »)."""

from __future__ import annotations

from ..protocol import AdapterInfo
from ..settings import Settings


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
                    "anthropic": True,  # clé .env ou profil `ant auth login`
                    "openai": s.openai_api_key,
                    "mistral": s.mistral_api_key,
                }.get(s.llm)
            ),
            note="regex + gabarits" if s.llm == "rules" else s.llm,
        ),
        info("hr", s.hr, s.hr == "sim", note="Web Bluetooth 0x180D" if s.hr == "ble" else "simulé"),
        info(
            "motion",
            s.motion,
            s.motion == "sim",
            note="DeviceMotionEvent 20 Hz" if s.motion == "device" else "simulé",
        ),
    ]
