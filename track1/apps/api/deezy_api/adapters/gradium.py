"""Adaptateur Gradium (TTS et ASR via WebSocket) — squelette réel conforme à la doc.

Documentation officielle : https://gradium.ai/llm.txt
- TTS : ``wss://api.gradium.ai/api/speech/tts``
- ASR : ``wss://api.gradium.ai/api/speech/asr``
- Authentification : en-tête HTTP ``x-api-key``.
- Protocole : message JSON ``setup``, puis ``text`` (TTS) ou ``audio`` base64 (ASR), puis ``end_of_stream``.
"""

from __future__ import annotations

import base64
import json
from collections.abc import AsyncIterator
from typing import Any

import websockets

TTS_URL = "wss://api.gradium.ai/api/speech/tts"
ASR_URL = "wss://api.gradium.ai/api/speech/asr"
GRADIUM_DOCS_URL = "https://gradium.ai/llm.txt"


class GradiumTTS:
    """Synthèse vocale Gradium (flux audio PCM/Opus en base64 sur WebSocket)."""

    def __init__(self, api_key: str, voice_id_fr: str = "", voice_id_pt: str = "") -> None:
        self.api_key = api_key
        self.voice_id_fr = voice_id_fr
        self.voice_id_pt = voice_id_pt

    async def synthesize(self, text: str, lang: str = "fr") -> bytes:
        if not self.api_key:
            raise RuntimeError(
                f"GRADIUM_API_KEY manquante pour GradiumTTS (voir {GRADIUM_DOCS_URL})"
            )
        voice_id = self.voice_id_pt if lang == "pt" else self.voice_id_fr
        setup: dict[str, Any] = {
            "type": "setup",
            "model_name": "default",
            "output_format": "pcm",
        }
        if voice_id:
            setup["voice_id"] = voice_id

        chunks: list[bytes] = []
        headers = {"x-api-key": self.api_key}
        async with websockets.connect(TTS_URL, additional_headers=headers) as ws:
            await ws.send(json.dumps(setup))
            await ws.send(json.dumps({"type": "text", "text": text}))
            await ws.send(json.dumps({"type": "end_of_stream"}))
            async for raw in ws:
                msg = json.loads(raw)
                if msg.get("type") == "audio" and msg.get("audio"):
                    chunks.append(base64.b64decode(msg["audio"]))
                elif msg.get("type") == "end_of_stream":
                    break
        return b"".join(chunks)


class GradiumASR:
    """Transcription temps réel Gradium sur WebSocket."""

    def __init__(self, api_key: str) -> None:
        self.api_key = api_key

    async def transcribe(
        self,
        pcm_chunks: AsyncIterator[bytes],
        *,
        keyword_boost: list[str] | None = None,
    ) -> str:
        if keyword_boost:
            raise NotImplementedError(
                "Le nom exact du paramètre de keyword boost Gradium n'est pas documenté "
                f"dans {GRADIUM_DOCS_URL} ; vérifier la documentation développeur Gradium "
                "avant de transmettre `keyword_boost` dans le message `setup`."
            )
        if not self.api_key:
            raise RuntimeError(
                f"GRADIUM_API_KEY manquante pour GradiumASR (voir {GRADIUM_DOCS_URL})"
            )
        headers = {"x-api-key": self.api_key}
        parts: list[str] = []
        async with websockets.connect(ASR_URL, additional_headers=headers) as ws:
            await ws.send(json.dumps({"type": "setup", "model_name": "default"}))
            async for chunk in pcm_chunks:
                await ws.send(
                    json.dumps({"type": "audio", "audio": base64.b64encode(chunk).decode("ascii")})
                )
            await ws.send(json.dumps({"type": "end_of_stream"}))
            async for raw in ws:
                msg = json.loads(raw)
                if msg.get("type") == "text" and msg.get("text"):
                    parts.append(str(msg["text"]))
                elif msg.get("type") == "end_of_stream":
                    break
        return " ".join(parts).strip()
