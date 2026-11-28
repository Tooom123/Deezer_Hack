"""Bouton « parler au DJ » : audio du téléphone → Gradium ASR → intention / réponse de jeu.

Le téléphone envoie des ``voice.audio`` (PCM 16 bits LE mono, base64) d'un même ``utterance``,
puis un dernier message ``final=True``. On assemble, on transcrit avec Gradium (mots-clés
boostés selon le contexte), on renvoie ``voice.transcript`` au téléphone, puis on réinjecte le
texte dans le chemin normal (``intent.text`` ou ``game.answer``) via ``Party.dispatch``.

Sans clé Gradium (``STT`` ≠ ``gradium``), le téléphone garde sa reconnaissance navigateur et
envoie directement ``intent.text`` : ce service répond alors ``ok=False, engine="none"``.
"""

from __future__ import annotations

import base64
import binascii
import re
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any

import structlog

from .. import protocol as P
from ..adapters.gradium import GradiumASR, GradiumError
from .clock import now_ms

if TYPE_CHECKING:
    from ..party import Client, Party

log = structlog.get_logger()

MAX_UTTERANCE_BYTES = 24000 * 2 * 15  # 15 s de PCM 24 kHz
STALE_MS = 30_000

# Mots toujours boostés pour les commandes vocales
COMMAND_KEYWORDS = [
    "Deezy",
    "blind test",
    "blindtest",
    "dédicace",
    "statues",
    "replay",
    "skip",
    "suivant",
    "calme",
    "danse",
    "ambiance",
    "portugais",
    "français",
]


# « Deezy » est souvent transcrit « Dizzy », « Dizy », « Disi »… (test réel Gradium, 28/11)
_BRAND = re.compile(
    r"\b(?:d(?:ee|i|ea|ie|e)z+(?:y|ie|i|ee)|d(?:ee|i)s+(?:y|i)|diza[iïy])(?!\w)", re.IGNORECASE
)


def fix_brand(text: str) -> str:
    """Remet le nom du DJ dans une transcription."""
    return _BRAND.sub("Deezy", text)


@dataclass
class _Utterance:
    purpose: str
    sample_rate: int
    started_ms: int
    speech_ts: float | None
    chunks: dict[int, bytes] = field(default_factory=dict)
    size: int = 0


class VoiceInput:
    def __init__(self, party: Party) -> None:
        self.party = party
        self._pending: dict[tuple[str, str], _Utterance] = {}
        self._asr: GradiumASR | None = None

    @property
    def enabled(self) -> bool:
        s = self.party.settings
        return s.stt == "gradium" and bool(s.gradium_api_key)

    def asr(self) -> GradiumASR:
        if self._asr is None:
            self._asr = GradiumASR(self.party.settings.gradium_api_key)
        return self._asr

    # ---------------------------------------------------------------- contexte
    def keywords_for(self, purpose: str) -> list[str]:
        """Mots-clés boostés : commandes, prénoms, artistes du groupe, titre de la manche."""
        words: list[str] = []
        for g in self.party.guests.values():
            words.append(g.name)
            words.extend(a.name for a in g.public.liked)
        if purpose == "command":
            words.extend(COMMAND_KEYWORDS)
        if purpose == "answer":
            bt = self.party.services.get("blindtest")
            track = getattr(bt, "_round_track", None)
            if track is not None:
                words.extend([str(track.title), str(track.artist_name)])
        return words

    # ---------------------------------------------------------------- messages
    async def on_audio(self, client: Client | None, _t: str, data: P.Msg) -> None:
        assert isinstance(data, P.VoiceAudio)
        if client is None:
            return
        key = (client.id, data.utterance or "default")
        now = now_ms()
        self._drop_stale(now)
        utt = self._pending.get(key)
        if utt is None:
            utt = _Utterance(
                purpose=data.purpose,
                sample_rate=data.sample_rate,
                started_ms=now,
                speech_ts=data.ts,
            )
            self._pending[key] = utt
        if data.pcm:
            try:
                raw = base64.b64decode(data.pcm, validate=True)
            except (binascii.Error, ValueError):
                await self._reply(client, data, "", ok=False, error="audio illisible")
                self._pending.pop(key, None)
                return
            if utt.size + len(raw) > MAX_UTTERANCE_BYTES:
                await self._reply(client, data, "", ok=False, error="énoncé trop long (15 s max)")
                self._pending.pop(key, None)
                return
            utt.chunks[data.seq] = raw
            utt.size += len(raw)
        if not data.final:
            return
        self._pending.pop(key, None)
        await self._finish(client, data, utt)

    async def _finish(self, client: Client, data: P.VoiceAudio, utt: _Utterance) -> None:
        if not self.enabled:
            await self._reply(
                client, data, "", ok=False, engine="none", error="STT Gradium inactif"
            )
            return
        if utt.sample_rate != 24000:
            await self._reply(client, data, "", ok=False, error="échantillonnage attendu : 24 kHz")
            return
        pcm = b"".join(utt.chunks[i] for i in sorted(utt.chunks))
        if len(pcm) < 24000 * 2 // 5:  # < 200 ms : appui accidentel
            await self._reply(client, data, "", ok=False, error="trop court")
            return

        async def frames() -> AsyncIterator[bytes]:
            yield pcm

        try:
            text = await self.asr().transcribe(
                frames(), lang=self.party.lang, keyword_boost=self.keywords_for(utt.purpose)
            )
        except (TimeoutError, GradiumError, OSError) as exc:
            log.warning("voice_input.asr_failed", error=type(exc).__name__)
            self.party.log(
                "voix", f"Transcription Gradium impossible ({type(exc).__name__})", "warn"
            )
            await self._reply(client, data, "", ok=False, error="transcription impossible")
            return

        text = fix_brand(text)
        await self._reply(client, data, text, ok=bool(text))
        if not text:
            return
        self.party.log("voix", f"🎙️ « {text} »")
        await self._route(client, utt, text)

    async def _route(self, client: Client, utt: _Utterance, text: str) -> None:
        ts = float(now_ms())
        if utt.purpose == "answer" and client.guest_id is None:
            # micro de la Scène (écran) pendant le blind test : on retrouve qui a parlé
            bt = self.party.services.get("blindtest")
            if bt is not None:
                await bt.handle_room_answer(text, ts)
            return
        if utt.purpose == "answer":
            await self.party.dispatch(
                client,
                "game.answer",
                P.GameAnswer(text=text, ts=ts, vad_start_ts=utt.speech_ts or float(utt.started_ms)),
            )
        elif utt.purpose == "command":
            await self.party.dispatch(
                client, "intent.text", P.IntentText(text=text, source="ptt", ts=ts)
            )
        else:  # taste : le téléphone résout les artistes et renvoie taste.submit
            await self.party.bus.publish("voice.taste", {"guest_id": client.guest_id, "text": text})

    async def _reply(
        self,
        client: Client,
        data: P.VoiceAudio,
        text: str,
        *,
        ok: bool,
        engine: str = "gradium",
        error: str | None = None,
    ) -> None:
        payload: dict[str, Any] = {
            "utterance": data.utterance,
            "purpose": data.purpose,
            "text": text,
            "ok": ok,
            "engine": engine,
            "error": error,
        }
        await self.party.send(client, "voice.transcript", P.VoiceTranscript(**payload))

    def _drop_stale(self, now: int) -> None:
        for key in [k for k, u in self._pending.items() if now - u.started_ms > STALE_MS]:
            self._pending.pop(key, None)


def attach(party: Party) -> None:
    vi = VoiceInput(party)
    party.services["voice_input"] = vi
    party.on("voice.audio", vi.on_audio)
