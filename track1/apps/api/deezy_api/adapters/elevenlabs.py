"""Voix du DJ par ElevenLabs (modèle Eleven v4, balises d'émotion).

Doc vérifiée le 28/11 (https://elevenlabs.io/docs) :
- ``POST https://api.elevenlabs.io/v1/text-to-speech/{voice_id}?output_format=wav_24000``,
  en-tête ``xi-api-key`` ; corps ``{text, model_id, language_code, voice_settings}``.
- ``eleven_v4`` (recommandé, successeur de v3) : français et portugais, balises entre crochets
  (``[excited]``, ``[shouting]``, ``[laughs]``…), majuscules = emphase, « … » = pause.
  Pas de SSML (``<break>`` ignoré).
- ``voice_settings`` : ``stability`` basse = plus d'émotion, ``style``, ``speed`` de 0,7 à 1,2.

Hybride Deezy : ElevenLabs pour la voix du DJ ; Gradium garde l'écoute (ASR, mots-clés) et sert
de voix de secours.
"""

from __future__ import annotations

import re
from typing import Any

import httpx

API_BASE = "https://api.elevenlabs.io/v1"
DEFAULT_MODEL = "eleven_v4"
# Voix française la plus expressive du casting du 28/11 (bibliothèque partagée, ajoutée au compte)
DEFAULT_VOICE_FR = "mvhJVdVoTWVUtL4keT7W"  # « Simon – Cheerful, Energetic »


# Mots que le DJ fait durer (testé le 28/11 : « Bliiiind teeeest » = +1 s, toujours compris par la
# transcription ; les tirets « Bli-i-ind » cassent le mot). Toujours pour le blind test, et pour
# les cris du DJ seulement quand ça chauffe ([shouting]). Au plus 2 mots étirés par réplique.
ALWAYS_STRETCH: list[tuple[str, str]] = [(r"blind[ -]?test", "bliiiind teeeest")]
HOT_STRETCH: list[tuple[str, str]] = [
    (r"allez", "alleeez"),
    (r"ouais", "ouaaais"),
    (r"yes", "yeeees"),
    (r"énorme", "énooorme"),
    (r"ça part", "ça paaart"),
    (r"c'est parti", "c'est partiiii"),
    (r"wouhou", "wouhouuuu"),
    (r"boum", "bouuum"),
    (r"dédicace", "dédicaaace"),
    (r"bruit", "bruiiit"),
]
MAX_STRETCHED = 2
STRETCH_VERSION = 1  # à incrémenter si les règles changent (invalide les prises en cache)


def _keep_case(src: str, repl: str) -> str:
    if src.isupper():
        return repl.upper()
    if src[:1].isupper():
        return repl[:1].upper() + repl[1:]
    return repl


def stretch_words(text: str, energy: float | None) -> str:
    """Fait durer les mots clés du DJ (« Blind test » → « Bliiiind teeeest »)."""
    rules = ALWAYS_STRETCH + (HOT_STRETCH if energy is not None and energy >= 0.9 else [])
    done = 0
    for pattern, repl in rules:
        if done >= MAX_STRETCHED:
            break
        rx = re.compile(rf"(?<![\w']){pattern}(?!\w)", re.IGNORECASE)
        m = rx.search(text)
        if m:
            text = text[: m.start()] + _keep_case(m.group(0), repl) + text[m.end() :]
            done += 1
    return text


class ElevenLabsError(RuntimeError):
    """Erreur ElevenLabs (le message ne contient jamais la clé)."""


def delivery_tag(energy: float | None) -> str:
    """Balise d'interprétation selon l'énergie de la soirée : toujours excité, crie quand ça chauffe."""
    if energy is None:
        return ""
    return "[shouting]" if energy >= 0.9 else "[excited]"


def voice_settings(energy: float | None) -> dict[str, Any]:
    e = 0.8 if energy is None else max(0.7, min(1.0, float(energy)))
    return {
        "stability": round(0.45 - 0.25 * (e - 0.7) / 0.3, 2),  # 0,45 → 0,20 : plus d'émotion
        "similarity_boost": 0.75,
        "style": round(0.5 + 0.3 * (e - 0.7) / 0.3, 2),  # 0,5 → 0,8
        "use_speaker_boost": True,
        "speed": round(1.05 + 0.1 * (e - 0.7) / 0.3, 2),  # 1,05 → 1,15 (max doc : 1,2)
    }


class ElevenLabsTTS:
    def __init__(
        self,
        api_key: str,
        voice_id_fr: str = "",
        voice_id_pt: str = "",
        *,
        model: str = DEFAULT_MODEL,
        timeout_s: float = 12.0,
    ) -> None:
        self.api_key = api_key
        self.voice_id_fr = voice_id_fr or DEFAULT_VOICE_FR
        self.voice_id_pt = voice_id_pt  # vide = pas de voix PT : Gradium prend le relais
        self.model = model
        self.timeout_s = timeout_s

    def voice_for(self, lang: str) -> str:
        return self.voice_id_pt if lang == "pt" else self.voice_id_fr

    def supports(self, lang: str) -> bool:
        return bool(self.api_key and self.voice_for(lang))

    def prepare(self, text: str, energy: float | None) -> str:
        text = stretch_words(text, energy)
        tag = delivery_tag(energy)
        return f"{tag} {text}" if tag and not text.lstrip().startswith("[") else text

    async def synthesize(self, text: str, lang: str = "fr", energy: float | None = None) -> bytes:
        """WAV 24 kHz mono de la réplique, interprétée selon l'énergie."""
        voice = self.voice_for(lang)
        if not self.api_key or not voice:
            raise ElevenLabsError("ElevenLabs non configuré pour cette langue")
        body = {
            "text": self.prepare(text, energy),
            "model_id": self.model,
            "language_code": "pt" if lang == "pt" else "fr",
            "voice_settings": voice_settings(energy),
        }
        async with httpx.AsyncClient(timeout=self.timeout_s) as client:
            res = await client.post(
                f"{API_BASE}/text-to-speech/{voice}",
                params={"output_format": "wav_24000"},
                json=body,
                headers={"xi-api-key": self.api_key},
            )
        if res.status_code != 200:
            raise ElevenLabsError(f"TTS ElevenLabs HTTP {res.status_code} : {res.text[:160]}")
        return res.content
