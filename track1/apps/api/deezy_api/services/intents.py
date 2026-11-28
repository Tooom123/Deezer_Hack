"""Routage des commandes vocales et texte (regex FR/PT + squelette LLM).

Commandes reconnues : ``blindtest``, ``skip``, ``calmer``, ``danser``, ``dedicace{to}``,
``statues``, ``langue{lang}``, ``replay``, ``veto``.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any

from .. import protocol as P

if TYPE_CHECKING:
    from ..party import Client, Party


def _norm(text: str) -> str:
    nfkd = unicodedata.normalize("NFKD", text.lower())
    return "".join(ch for ch in nfkd if not unicodedata.combining(ch)).strip()


@dataclass
class ParsedIntent:
    name: str
    args: dict[str, Any] = field(default_factory=dict)


def parse_intent(text: str) -> ParsedIntent | None:
    """Extrait une intention structurée depuis une phrase FR ou PT."""
    t = _norm(text)
    if not t:
        return None
    # Retire le mot d'activation éventuel
    t = re.sub(r"^(?:he|hey|eh|ei|salut|ok)\s+deezy[\s,!.:-]*", "", t).strip()

    if re.search(r"\b(blind\s*test|blinde|quiz|quizz|adivinha|jogo musical)\b", t):
        return ParsedIntent("blindtest")
    if re.search(r"\b(statues?|estatua|1\s*2\s*3\s*soleil|un deux trois soleil)\b", t):
        return ParsedIntent("statues")
    if re.search(r"\b(veto|joker|j'aime pas|jaime pas|nao gosto)\b", t):
        return ParsedIntent("veto")
    if re.search(r"\b(portugais|portugues|brasil|bresil)\b", t):
        return ParsedIntent("langue", {"lang": "pt"})
    if re.search(r"\b(francais|frances)\b", t):
        return ParsedIntent("langue", {"lang": "fr"})
    if re.search(r"\b(replay|resume|bilan|my deezer night|resumo)\b", t):
        return ParsedIntent("replay")
    m = re.search(
        r"(?:dedicace|dedicatoria|pour|para)\s+(?:a\s+|pour\s+|para\s+)?([a-z][a-z\s'-]{1,24})",
        t,
    )
    if m and re.search(r"\b(dedicace|dedicatoria)\b", t):
        to = m.group(1).strip().split()[0].capitalize()
        return ParsedIntent("dedicace", {"to": to})
    if re.search(r"\b(passe|suivant|suivante|next|skip|zappe|pula|proxima)\b", t):
        return ParsedIntent("skip")
    if re.search(r"\b(calme|calmer|doucement|apero|chill|baisse|relaxa|mais calmo)\b", t):
        return ParsedIntent("calmer")
    if re.search(
        r"\b(danse|danser|piste|bouge|monte le son|enflamme|anima|dancar|balada|aumenta)\b", t
    ):
        return ParsedIntent("danser")
    return None


async def execute_intent(
    party: Party,
    intent: ParsedIntent,
    *,
    guest_id: str | None = None,
    raw_text: str = "",
) -> None:
    dj = party.services.get("dj_voice")
    party.log("intent", f"Commande « {intent.name} » ({raw_text or intent.args})")

    if intent.name == "blindtest":
        if party.flags.get("blindtest", True):
            await party.bus.publish("intent.blindtest", {"guest_id": guest_id})
            await party.bus.publish("console.command", {"cmd": "blindtest.start", "args": {}})
    elif intent.name == "skip":
        player = party.services.get("player")
        if player is not None:
            await player.skip()
        if dj is not None:
            await dj.say("generic", priority=2)
    elif intent.name == "calmer":
        amb = party.services.get("ambiance")
        if amb is not None:
            await amb.set_ambiance("apero", "demandé à la voix", manual=True)
    elif intent.name == "danser":
        amb = party.services.get("ambiance")
        if amb is not None:
            await amb.set_ambiance("piste", "demandé à la voix", manual=True)
    elif intent.name == "dedicace":
        to = str(intent.args.get("to", "")).strip() or "la salle"
        await party.bus.publish(
            "dedication.requested",
            {"to": to, "from_guest_id": guest_id, "message": raw_text},
        )
        rec = party.services.get("recommender")
        if rec is not None:
            rec.add_dedication(to)
        if dj is not None:
            await dj.say("dedication", priority=2, name=to)
    elif intent.name == "statues":
        if party.flags.get("statues", True):
            await party.bus.publish("console.command", {"cmd": "statues.start", "args": {}})
    elif intent.name == "langue":
        lang = intent.args.get("lang")
        if lang in ("fr", "pt") and party.flags.get("bilingual", True):
            await party.set_lang(lang)
            if dj is not None:
                await dj.say("generic", priority=2)
    elif intent.name == "replay":
        await party.bus.publish("console.command", {"cmd": "replay.build", "args": {}})
    elif intent.name == "veto":
        await party.bus.publish("intent.veto", {"guest_id": guest_id})


def attach(party: Party) -> None:
    async def on_intent_text(client: Client | None, _t: str, data: P.Msg) -> None:
        assert isinstance(data, P.IntentText)
        parsed = parse_intent(data.text)
        if parsed is None:
            party.log("intent", f"Commande non reconnue : « {data.text} »")
            return
        await execute_intent(
            party,
            parsed,
            guest_id=client.guest_id if client else None,
            raw_text=data.text,
        )

    party.on("intent.text", on_intent_text)
