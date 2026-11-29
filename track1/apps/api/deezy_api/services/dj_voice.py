"""Voix du DJ Deezy : gabarits FR/PT (≥ 15 par événement, ≤ 12 mots, jamais 2× de suite).

Émet ``dj.say`` (pour le TTS navigateur ou Gradium + ducking WebAudio) et ``dj.caption``
(sous-titres teal sur la Scène).
"""

from __future__ import annotations

import asyncio
import random
import re
import secrets
from collections import OrderedDict
from typing import TYPE_CHECKING, Any

import structlog

from .. import protocol as P
from ..adapters.elevenlabs import (
    STRETCH_VERSION,
    ElevenLabsError,
    ElevenLabsTTS,
    delivery_tag,
    voice_settings,
)
from ..adapters.gradium import GradiumError, GradiumTTS, prosody_for, wav_duration_ms
from .clock import now_ms
from .dj_lines import TEMPLATES_FR, TEMPLATES_PT
from .dj_takes import best_of, cached_take, store_take, take_key

log = structlog.get_logger()

# Répliques synthétisées par Gradium, servies par ``GET /api/tts/{id}.wav`` (mémoire, LRU)
TTS_CACHE: OrderedDict[str, bytes] = OrderedDict()
TTS_CACHE_MAX = 64
TTS_TIMEOUT_S = 8.0


def cache_tts(say_id: str, wav: bytes) -> None:
    TTS_CACHE[say_id] = wav
    TTS_CACHE.move_to_end(say_id)
    while len(TTS_CACHE) > TTS_CACHE_MAX:
        TTS_CACHE.popitem(last=False)


if TYPE_CHECKING:
    from ..party import Party


def starts_with_exclamation(line: str) -> bool:
    """« Boum ! … », « Hé Inès ! … » : la phrase s'ouvre déjà sur une exclamation courte."""
    head, sep, _ = line.partition("!")
    return bool(sep) and len(head.split()) <= 2


_ELISION = re.compile(r"\b([dD])e ([AEIOUYÂÊÎÔÛÉÈHaeiouyâêîôûéèh])")


def elide(text: str) -> str:
    """« de Angèle » → « d'Angèle » (les noms d'artistes arrivent après le gabarit)."""
    return _ELISION.sub(r"\1'\2", text)


# Plancher d'énergie du DJ : toujours pêchu, même à l'apéro
ENERGY_FLOOR = 0.7

# Interjections du DJ quand la soirée chauffe (énergie > 0,8)
HYPE_FR = ["Ouais !", "Allez !", "Wouhou !", "Oh là là !", "Énorme !", "Yes !", "Ça part !"]
HYPE_PT = ["Isso aí!", "Vamos!", "Uhuu!", "Que isso!", "Demais!", "Bora!"]

# Au moins 15 gabarits FR par grand type d'événement, tous ≤ 12 mots.
# Répliques : voir dj_lines.py (style club, toujours plein d'énergie)


class DjVoice:
    def __init__(self, party: Party) -> None:
        self.party = party
        self._rng = random.Random(f"dj-{party.code}")
        self._last_line: dict[str, str] = {}
        self._busy_until: int = 0
        self._last_unison_say: int = 0
        self._last_chorus_say: int = 0
        self._deferred: list[tuple[str, str | None, int, dict[str, Any]]] = []
        self._tts: GradiumTTS | None = None
        self._eleven: ElevenLabsTTS | None = None
        self._last_hype = ""

    def gradium_tts(self) -> GradiumTTS | None:
        s = self.party.settings
        if s.tts not in ("gradium", "elevenlabs") or not s.gradium_api_key:
            return None
        if self._tts is None:
            self._tts = GradiumTTS(s.gradium_api_key, s.gradium_voice_id_fr, s.gradium_voice_id_pt)
        return self._tts

    def elevenlabs_tts(self) -> ElevenLabsTTS | None:
        s = self.party.settings
        if s.tts != "elevenlabs" or not s.elevenlabs_api_key:
            return None
        if self._eleven is None:
            self._eleven = ElevenLabsTTS(
                s.elevenlabs_api_key,
                s.elevenlabs_voice_id_fr,
                s.elevenlabs_voice_id_pt,
                model=s.elevenlabs_model,
            )
        return self._eleven

    def tts_engines(self, lang: P.Lang) -> list[tuple[str, Any]]:
        """Moteurs de voix par ordre de préférence : ElevenLabs (hybride), puis Gradium."""
        engines: list[tuple[str, Any]] = []
        el = self.elevenlabs_tts()
        if el is not None and el.supports(lang):
            engines.append(("elevenlabs", el))
        gr = self.gradium_tts()
        if gr is not None:
            engines.append(("gradium", gr))
        return engines

    def _take_key(self, name: str, tts: Any, line: str, lang: P.Lang, energy: float | None) -> str:
        if name == "elevenlabs":
            style = {
                **voice_settings(energy),
                "tag": delivery_tag(energy),
                "stretch": STRETCH_VERSION,
            }
            return take_key(tts.voice_for(lang), tts.model, line, style)
        return take_key(tts.voice_for(lang), "default", line, prosody_for(energy))

    def energy(self, event: str = "generic") -> float:
        """Excitation du DJ liée à l'ambiance de la soirée.

        Indice d'unisson (la salle bouge ensemble), ambiance (apéro / piste), énergie cible de la
        courbe de soirée, et un coup de boost pour les moments forts (blind test, refrain, dédicace).
        """
        e = ENERGY_FLOOR
        unisson = self.party.services.get("unisson")
        if unisson is not None:
            e += 0.15 * max(0.0, min(1.0, unisson.u100() / 100.0))
        e += 0.08 if self.party.ambiance == "piste" else 0.0
        curve = self.party.services.get("party_curve")
        if curve is not None:
            e += 0.08 * max(0.0, float(curve.target_energy) - 0.4)
        if event.startswith(("blindtest", "unison", "chorus", "dedication", "statues")):
            e += 0.08
        if self.party.mode == "blindtest":
            e += 0.05
        return round(max(ENERGY_FLOOR, min(1.0, e)), 3)

    def hype(self, line: str, lang: P.Lang, energy: float) -> str:
        """Quand ça chauffe, le DJ lance une interjection avant sa phrase (jamais deux fois de suite)."""
        if energy < 0.8 or self._rng.random() > (energy - 0.7) * 2.5:
            return line
        if starts_with_exclamation(line):
            return line  # la phrase s'ouvre déjà sur une exclamation courte (« Boum ! »)
        bank = HYPE_PT if lang == "pt" else HYPE_FR
        choices = [h for h in bank if h != self._last_hype] or bank
        h = self._rng.choice(choices)
        self._last_hype = h
        return f"{h} {line}"

    def has_take(self, line: str, lang: P.Lang, energy: float) -> bool:
        engines = self.tts_engines(lang)
        if not engines or not self.party.settings.dj_takes_cache:
            return False
        name, tts = engines[0]
        return cached_take(self._take_key(name, tts, line, lang, energy)) is not None

    async def synthesize(
        self, say_id: str, line: str, lang: P.Lang, energy: float | None = None
    ) -> tuple[str, int, str] | None:
        """Voix du DJ : ElevenLabs puis Gradium ; renvoie (url, durée ms, moteur) ou None
        (repli voix du navigateur)."""
        s = self.party.settings
        for name, tts in self.tts_engines(lang):
            key = self._take_key(name, tts, line, lang, energy)
            cached = cached_take(key) if s.dj_takes_cache else None
            try:
                if cached is not None:
                    wav = cached  # prise déjà générée : instantané
                else:
                    takes = 1 if name == "elevenlabs" else s.dj_takes  # ElevenLabs : stable
                    # Gradium varie d'une prise à l'autre : meilleure prise sur N
                    engine = tts

                    async def make(engine: Any = engine) -> bytes:
                        wav_bytes: bytes = await engine.synthesize(line, lang, energy)
                        return wav_bytes

                    wav, _score = await asyncio.wait_for(
                        best_of(make, takes=takes), timeout=TTS_TIMEOUT_S
                    )
                    if s.dj_takes_cache:
                        store_take(key, wav)
            except (TimeoutError, GradiumError, ElevenLabsError, OSError) as exc:
                log.warning("dj_voice.tts_failed", engine=name, error=type(exc).__name__)
                self.party.log("dj", f"Voix {name} indisponible ({type(exc).__name__})", "warn")
                continue
            cache_tts(say_id, wav)
            return f"/api/tts/{say_id}.wav", wav_duration_ms(wav) or 0, name
        return None

    def pick_line(self, event: str, lang: P.Lang, **ctx: Any) -> str:
        bank = TEMPLATES_PT if lang == "pt" else TEMPLATES_FR
        lines = bank.get(event) or TEMPLATES_FR.get(event) or TEMPLATES_FR["generic"]
        key = f"{lang}:{event}"
        prev = self._last_line.get(key)
        choices = [line for line in lines if line != prev] or lines
        raw = self._rng.choice(choices)
        self._last_line[key] = raw
        try:
            return elide(raw.format(**ctx))
        except Exception:
            return raw

    async def say(
        self,
        event: str,
        *,
        text: str | None = None,
        priority: int = 1,
        **ctx: Any,
    ) -> str | None:
        if not self.party.flags.get("dj_voice", True):
            return None
        # En Mode Blindé, les répliques hors jeu (ambiance, décrochage, titre…) sont mises en attente
        if self.party.mode == "blindtest" and not event.startswith("blindtest") and priority < 3:
            self._deferred = [item for item in self._deferred if item[0] != event]
            self._deferred.append((event, text, priority, dict(ctx)))
            if len(self._deferred) > 2:
                self._deferred = self._deferred[-2:]
            return None
        now = now_ms()
        if priority < 2 and now < self._busy_until:
            return None
        lang = self.party.lang
        line = (text.strip() if text else self.pick_line(event, lang, **ctx)).strip()
        if not line:
            return None
        energy = self.energy(event)
        # Phrases imposées (console, LLM) telles quelles ; une réplique déjà pré-générée aussi
        # (son interjection ferait rater le cache, et elle est déjà pêchue)
        if not text and not self.has_take(line, lang, energy):
            line = self.hype(line, lang, energy)
        words = len(line.split())
        duration_ms = max(1600, min(4800, int(words * 340 + 600)))
        self._busy_until = now + duration_ms + 800
        say_id = "dj-" + secrets.token_hex(4)
        tts_lang = "pt-BR" if lang == "pt" else "fr-FR"
        engine: Any = "browser"
        audio_url: str | None = None
        synth = await self.synthesize(say_id, line, lang, energy)
        if synth is not None:
            audio_url, real_ms, engine = synth
            if real_ms:
                duration_ms = real_ms
            now = now_ms()
            self._busy_until = now + duration_ms + 800
        await self.party.broadcast(
            "dj.say",
            P.DjSay(
                id=say_id,
                text=line,
                lang=lang,
                event=event,
                duration_ms=duration_ms,
                priority=priority,
                audio_url=audio_url,
                tts=P.TtsInstruction(
                    engine=engine,
                    lang=tts_lang,
                    rate=round(1.0 + 0.2 * energy, 2),
                    pitch=round(1.0 + 0.15 * energy, 2),
                ),
            ),
        )
        await self.party.broadcast(
            "dj.caption",
            P.DjCaption(id=say_id, text=line, until_ts=now + duration_ms + 1400),
        )
        self.party.log("dj", f"« {line} »")
        return line

    async def on_tick(self, ts: int) -> None:
        if self.party.mode != "party":
            return
        if self._deferred and ts >= self._busy_until:
            event, text, priority, ctx = self._deferred.pop(0)
            await self.say(event, text=text, priority=priority, **ctx)
            return
        unisson = self.party.services.get("unisson")
        if unisson is None:
            return
        u100 = unisson.u100()
        if u100 >= 74.0 and ts - self._last_unison_say >= 45_000:
            self._last_unison_say = ts
            await self.say("unison_high", priority=1)
        elif (
            self.party.flags.get("chorale", True)
            and unisson.chorus is not None
            and unisson.chorus >= 0.65
            and ts - self._last_chorus_say >= 45_000
        ):
            self._last_chorus_say = ts
            await self.say("chorus", priority=1)
            await self.party.bus.publish("chorale.moment", {"ts": ts, "u": u100})


def attach(party: Party) -> None:
    dj = DjVoice(party)
    party.services["dj_voice"] = dj
    party.on_tick(dj.on_tick)

    async def on_ambiance(evt: dict[str, Any]) -> None:
        amb = evt.get("ambiance")
        await dj.say("ambiance_piste" if amb == "piste" else "ambiance_apero", priority=2)

    async def on_rescue(evt: dict[str, Any]) -> None:
        await dj.say("dropout_rescue", priority=2, name=evt.get("name", "toi"))

    # Le DJ présente le titre suivant PENDANT LA FIN du titre en cours (~7 s avant la
    # transition), pas au début du suivant : la voix ne coupe jamais le départ d'un morceau.
    announce_lead_ms = 7000
    announce: dict[str, asyncio.Task[None] | None] = {"task": None}

    async def on_player_next(evt: dict[str, Any]) -> None:
        tl = party.services.get("timeline")
        player = party.services.get("player")
        if tl is None or tl.current is None or tl.next is None or party.mode != "party":
            return
        nxt = tl.next.track
        when = getattr(player, "transition_ts", None) or tl.next.start_ts

        async def later() -> None:
            await asyncio.sleep(max(0.0, (when - now_ms() - announce_lead_ms) / 1000))
            # toujours le même titre suivant (une demande a pu le remplacer entre-temps)
            if party.mode == "party" and tl.next is not None and tl.next.track.id == nxt.id:
                await dj.say("track_next", priority=2, title=nxt.title, artist=nxt.artist)

        prev = announce["task"]
        if prev is not None and not prev.done():
            prev.cancel()
        announce["task"] = asyncio.create_task(later())

    async def on_track_started(evt: dict[str, Any]) -> None:
        tl = party.services.get("timeline")
        cur = tl.current if tl else None
        # seul le tout premier titre est annoncé à son départ (il n'y a rien avant)
        if tl is not None and cur is not None and party.mode == "party" and not tl.played:
            await dj.say(
                "track_start",
                priority=1,
                title=cur.track.title,
                artist=cur.track.artist,
            )

    async def on_console(evt: dict[str, Any]) -> None:
        if evt.get("cmd") == "dj.say":
            txt = str((evt.get("args") or {}).get("text", "")).strip()
            if txt:
                await dj.say("generic", text=txt, priority=3)

    pending: set[asyncio.Task[str | None]] = set()

    async def on_request(evt: dict[str, Any]) -> None:
        event = str(evt.get("event") or "")
        text = str(evt.get("text") or "").strip() or None
        if text is None and event not in TEMPLATES_FR:
            return
        ctx = {k: v for k, v in evt.items() if k not in ("topic", "event", "text", "priority")}
        task = asyncio.create_task(
            dj.say(event or "generic", text=text, priority=int(evt.get("priority") or 1), **ctx)
        )
        pending.add(task)
        task.add_done_callback(pending.discard)

    party.bus.subscribe("ambiance.changed", on_ambiance)
    party.bus.subscribe("dj.request", on_request)
    party.bus.subscribe("dropout.rescue", on_rescue)
    party.bus.subscribe("track.started", on_track_started)
    party.bus.subscribe("player.next", on_player_next)
    party.bus.subscribe("console.command", on_console)
