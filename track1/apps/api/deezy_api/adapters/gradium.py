"""Adaptateur Gradium : synthèse (TTS) et transcription (ASR).

Conforme à la documentation officielle (vérifiée le 28/11/2026) :
- https://docs.gradium.ai/api-reference/endpoint/stt-websocket.md
- https://docs.gradium.ai/api-reference/endpoint/tts-post.md
- https://docs.gradium.ai/guides/recipes/keyword-boosting.md
- https://docs.gradium.ai/guides/recipes/turn-taking.md

Points clés du protocole :
- Authentification : en-tête HTTP ``x-api-key``.
- TTS REST : ``POST /api/speech/tts`` avec ``only_audio: true`` → octets audio bruts (WAV).
- ASR WebSocket : ``setup`` (``input_format``, ``json_config.language`` obligatoire), attendre
  ``ready``, envoyer ``{"type": "audio", "audio": <base64>}`` (PCM 16 bits LE mono 24 kHz,
  trames de 80 ms = 1920 échantillons), puis ``end_of_stream`` ; le serveur répond par des
  messages ``text`` / ``end_text`` / ``step`` puis ``end_of_stream``.
- Mots-clés boostés : ``json_config.keywords = {"words": [...], "boost": 3}`` ; un mot = un token
  (pas d'espace), sensible à la casse et aux accents, 500 mots au maximum, boost de -6 à 6.
"""

from __future__ import annotations

import asyncio
import base64
import json
import struct
import unicodedata
from collections.abc import AsyncIterator, Iterable
from typing import Any

import httpx
import websockets

API_BASE = "https://api.gradium.ai/api"
TTS_REST_URL = f"{API_BASE}/speech/tts"
ASR_URL = "wss://api.gradium.ai/api/speech/asr"
GRADIUM_DOCS_URL = "https://docs.gradium.ai/llms.txt"

# Voix « flagship » de la bibliothèque Gradium (docs, table des voix)
DEFAULT_VOICE_FR = "F7Iib4MAyHIRed0x"  # Armand, fr, masculine
DEFAULT_VOICE_PT = "Qit9Oc9fEO9yXsVw"  # Caio, pt-BR, masculine

ASR_SAMPLE_RATE = 24000
# Limite de la clé Gradium mesurée le 28/11 : 3 sessions ASR actives au maximum
# (« Concurrency limit exceeded: 3 active sessions »). Au-delà, on fait la queue.
MAX_ASR_SESSIONS = 3
ASR_RETRIES = 2
_asr_slots: asyncio.Semaphore | None = None


def asr_slots() -> asyncio.Semaphore:
    global _asr_slots
    if _asr_slots is None:
        _asr_slots = asyncio.Semaphore(MAX_ASR_SESSIONS)
    return _asr_slots


ASR_FRAME_SAMPLES = 1920  # 80 ms à 24 kHz
MAX_KEYWORDS = 500


class GradiumError(RuntimeError):
    """Erreur renvoyée par l'API Gradium (le message ne contient jamais la clé)."""


def build_keywords(terms: Iterable[str]) -> list[str]:
    """Prépare une liste de mots-clés selon la recette officielle.

    Découpe les expressions en mots, ajoute les variantes minuscule et sans accent,
    déduplique en gardant l'ordre, et plafonne à 500 entrées.
    """
    out: list[str] = []
    seen: set[str] = set()

    def push(word: str) -> None:
        if word and word not in seen and len(out) < MAX_KEYWORDS:
            seen.add(word)
            out.append(word)

    for term in terms:
        for raw in str(term).replace("-", " ").split():
            word = raw.strip(".,;:!?()[]{}\"'«»")
            if len(word) < 2:
                continue
            plain = "".join(
                c for c in unicodedata.normalize("NFD", word) if unicodedata.category(c) != "Mn"
            )
            for variant in (word, word.lower(), plain, plain.lower()):
                push(variant)
    return out


def wav_duration_ms(wav: bytes) -> int | None:
    """Durée d'un WAV PCM (en-tête ``fmt``), robuste aux longueurs factices du streaming."""
    if len(wav) < 44 or wav[:4] != b"RIFF" or wav[8:12] != b"WAVE":
        return None
    pos = 12
    byte_rate = 0
    while pos + 8 <= len(wav):
        cid = wav[pos : pos + 4]
        size = struct.unpack("<I", wav[pos + 4 : pos + 8])[0]
        if cid == b"fmt " and pos + 16 <= len(wav):
            byte_rate = struct.unpack("<I", wav[pos + 16 : pos + 20])[0]
        if cid == b"data":
            if not byte_rate:
                return None
            data_len = len(wav) - (pos + 8)
            return int(data_len * 1000 / byte_rate)
        pos += 8 + size + (size & 1)
    return None


def prosody_for(energy: float | None) -> dict[str, float]:
    """Réglages Gradium selon l'énergie de la soirée (mesures réelles du 28/11) :

    - ``padding_bonus`` négatif = débit plus rapide (-2 → environ 10 % plus court) ;
    - ``temp`` plus haut = intonation plus variée (Armand : σ 3,2 demi-tons à 0,7 → 4,3 à 1,2).
    Le DJ reste toujours plein d'énergie (plancher 0,7) : jamais de voix « morne ».
    """
    if energy is None:
        return {}
    level = energy_level(energy)
    # Balayage réel du 28/11 (voix A) : meilleur à temp 1,25 / débit -1,5 ; au-delà de -1,5 le
    # débit ne gagne plus rien et Gradium commence à bafouiller (temp 1,4 : erreurs).
    return {"temp": round(0.75 + 0.5 * level, 2), "padding_bonus": round(-0.3 - 1.2 * level, 2)}


def energy_level(energy: float) -> float:
    """Deux paliers seulement (« chaud » 0,8 / « feu » 1,0) pour réutiliser les prises en cache."""
    return 1.0 if float(energy) >= 0.9 else 0.8


class GradiumTTS:
    """Synthèse vocale Gradium via l'endpoint REST (réponse WAV directe)."""

    def __init__(
        self,
        api_key: str,
        voice_id_fr: str = "",
        voice_id_pt: str = "",
        *,
        timeout_s: float = 12.0,
    ) -> None:
        self.api_key = api_key
        self.voice_id_fr = voice_id_fr or DEFAULT_VOICE_FR
        self.voice_id_pt = voice_id_pt or DEFAULT_VOICE_PT
        self.timeout_s = timeout_s

    def voice_for(self, lang: str) -> str:
        return self.voice_id_pt if lang == "pt" else self.voice_id_fr

    async def synthesize(self, text: str, lang: str = "fr", energy: float | None = None) -> bytes:
        """Renvoie un fichier WAV (48 kHz, 16 bits, mono).

        ``energy`` (0 à 1) règle la prosodie : plus la soirée chauffe, plus le DJ parle vite
        et avec du relief (voir ``prosody_for``).
        """
        if not self.api_key:
            raise GradiumError(f"GRADIUM_API_KEY manquante (voir {GRADIUM_DOCS_URL})")
        body: dict[str, Any] = {
            "text": text,
            "voice_id": self.voice_for(lang),
            "output_format": "wav",
            "model_name": "default",
            "only_audio": True,
            # REST : json_config est une chaîne JSON ; règles de lecture adaptées à la langue
            "json_config": json.dumps(
                {"rewrite_rules": "pt" if lang == "pt" else "fr", **prosody_for(energy)}
            ),
        }
        async with httpx.AsyncClient(timeout=self.timeout_s) as client:
            res = await client.post(TTS_REST_URL, json=body, headers={"x-api-key": self.api_key})
        if res.status_code != 200:
            raise GradiumError(f"TTS Gradium HTTP {res.status_code} : {res.text[:200]}")
        return res.content


class GradiumASR:
    """Transcription Gradium sur WebSocket (un énoncé complet par appel)."""

    def __init__(self, api_key: str, *, timeout_s: float = 15.0) -> None:
        self.api_key = api_key
        self.timeout_s = timeout_s

    @staticmethod
    def setup_message(
        lang: str, keyword_boost: list[str] | None = None, boost: float = 3.0
    ) -> dict[str, Any]:
        json_config: dict[str, Any] = {"language": lang if lang in ("fr", "pt") else "fr"}
        if keyword_boost:
            words = build_keywords(keyword_boost)
            if words:
                json_config["keywords"] = {"words": words, "boost": max(-6.0, min(6.0, boost))}
        return {
            "type": "setup",
            "model_name": "default",
            "input_format": f"pcm_{ASR_SAMPLE_RATE}",
            "json_config": json_config,
        }

    async def transcribe(
        self,
        pcm_chunks: AsyncIterator[bytes],
        *,
        lang: str = "fr",
        keyword_boost: list[str] | None = None,
    ) -> str:
        """Transcrit un flux PCM 16 bits LE mono 24 kHz (déjà découpé ou non)."""
        if not self.api_key:
            raise GradiumError(f"GRADIUM_API_KEY manquante (voir {GRADIUM_DOCS_URL})")
        chunks = [c async for c in pcm_chunks]  # rejouable en cas de nouvel essai

        async def replay() -> AsyncIterator[bytes]:
            for c in chunks:
                yield c

        for attempt in range(ASR_RETRIES + 1):
            async with asr_slots():  # au plus 3 sessions en même temps : les autres attendent
                try:
                    return await asyncio.wait_for(
                        self._transcribe(replay(), lang, keyword_boost), timeout=self.timeout_s
                    )
                except GradiumError as exc:
                    if "concurrency" not in str(exc).lower() or attempt == ASR_RETRIES:
                        raise
            await asyncio.sleep(0.4 * (attempt + 1))  # une autre app utilise peut-être la clé
        raise GradiumError("ASR Gradium : limite de sessions simultanées")

    async def _transcribe(
        self, pcm_chunks: AsyncIterator[bytes], lang: str, keyword_boost: list[str] | None
    ) -> str:
        headers = {"x-api-key": self.api_key}
        parts: list[str] = []
        async with websockets.connect(ASR_URL, additional_headers=headers) as ws:
            await ws.send(json.dumps(self.setup_message(lang, keyword_boost)))
            ready = json.loads(await ws.recv())
            if ready.get("type") == "error":
                raise GradiumError(f"ASR Gradium : {ready.get('message', 'erreur')}")
            if ready.get("type") != "ready":
                raise GradiumError(f"ASR Gradium : réponse inattendue {ready.get('type')!r}")

            frame_bytes = ASR_FRAME_SAMPLES * 2
            buf = b""
            async for chunk in pcm_chunks:
                buf += chunk
                while len(buf) >= frame_bytes:
                    frame, buf = buf[:frame_bytes], buf[frame_bytes:]
                    await ws.send(
                        json.dumps({"type": "audio", "audio": base64.b64encode(frame).decode()})
                    )
            if buf:
                await ws.send(
                    json.dumps({"type": "audio", "audio": base64.b64encode(buf).decode()})
                )
            await ws.send(json.dumps({"type": "end_of_stream"}))

            async for raw in ws:
                msg = json.loads(raw)
                kind = msg.get("type")
                if kind == "text" and msg.get("text"):
                    parts.append(str(msg["text"]))
                elif kind == "error":
                    raise GradiumError(f"ASR Gradium : {msg.get('message', 'erreur')}")
                elif kind == "end_of_stream":
                    break
        return " ".join(p.strip() for p in parts if p.strip()).strip()


def turn_has_probably_ended(msg: dict[str, Any], threshold: float = 0.5) -> bool:
    """Règle de fin de tour de la recette « turn-taking » (horizon le plus long)."""
    if msg.get("type") != "step" or not msg.get("vad"):
        return False
    return float(msg["vad"][-1].get("inactivity_prob", 0.0)) > threshold
