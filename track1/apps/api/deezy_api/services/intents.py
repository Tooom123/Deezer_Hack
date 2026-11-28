"""Routage des commandes vocales et texte : regex FR/PT d'abord, LLM en repli (``LLM=ollama``).

Commandes reconnues : ``blindtest``, ``skip``, ``calmer``, ``danser``, ``dedicace{to}``,
``statues``, ``langue{lang}``, ``replay``, ``veto``.
"""

from __future__ import annotations

import asyncio
import contextlib
import re
import unicodedata
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any

import structlog

from .. import protocol as P
from ..adapters.llm import LLMAdapter, LLMError, OllamaLLM, RulesLLM, make_llm

log = structlog.get_logger()

INTENT_NAMES = [
    "jouer",
    "blindtest",
    "skip",
    "calmer",
    "danser",
    "dedicace",
    "statues",
    "langue",
    "replay",
    "veto",
    "none",
]

# Schéma strict : toutes les propriétés requises, pas de champ libre (structured outputs)
INTENT_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "intent": {"type": "string", "enum": INTENT_NAMES},
        "to": {"type": "string", "description": "prénom du destinataire (dedicace), sinon vide"},
        "lang": {"type": "string", "enum": ["fr", "pt", ""]},
        "artist": {"type": "string", "description": "artiste ou titre demandé (jouer), sinon vide"},
    },
    "required": ["intent", "to", "lang", "artist"],
    "additionalProperties": False,
}

# Partie fixe d'abord, phrase de l'invité à la fin : le début du prompt reste identique d'un
# appel à l'autre (cache de préfixe d'Ollama, réponse plus rapide sur le CPU du portable).
INTENT_PROMPT = """Tu es le routeur de commandes de Deezy, un DJ de soirée. Un invité parle au DJ
(transcription automatique, avec des fautes). Choisis UNE intention :
- jouer : l'invité demande un artiste ou un titre précis ("artist" = ce qu'il demande)
- blindtest : lancer un blind test, un quiz, un jeu où on devine les chansons
- skip : passer au morceau suivant, changer de chanson
- calmer : musique plus calme, baisser l'énergie
- danser : musique pour danser, monter l'énergie
- dedicace : dédier le prochain morceau à quelqu'un ("to" = son prénom)
- statues : jeu des statues musicales
- langue : changer la langue du DJ ("lang" = fr ou pt)
- replay : montrer le bilan, le récap de la soirée
- veto : l'invité n'aime pas le morceau en cours
- none : tout le reste (bavardage, question sans rapport avec la musique)
"to", "lang" et "artist" restent vides quand ils ne servent pas.

Exemples :
« mets du PNL » → jouer, artist = PNL
« j'ai envie d'écouter Angèle » → jouer, artist = Angèle
« mets un truc plus posé » → calmer
« fais péter les basses » → danser
« celle-là elle est nulle » → veto
« change de chanson » → skip
« on joue à deviner les titres ? » → blindtest
« la prochaine pour Léa » → dedicace, to = Léa
« montre le récap » → replay
« il fait chaud ici » → none
« t'as vu le match hier » → none

Invités présents : {guests}.
Phrase de l'invité : « {text} »"""


async def route_with_llm(llm: LLMAdapter, text: str, guest_names: list[str]) -> ParsedIntent | None:
    """Repli LLM quand les regex échouent ; renvoie None si rien d'exploitable."""
    if isinstance(llm, RulesLLM):
        return None
    prompt = INTENT_PROMPT.format(
        text=text.replace("»", '"')[:300], guests=", ".join(guest_names) or "aucun"
    )
    data = await llm.complete_json(INTENT_SCHEMA, prompt)
    name = str(data.get("intent", "none"))
    if name not in INTENT_NAMES or name == "none":
        return None
    args: dict[str, Any] = {}
    if name == "dedicace":
        to = str(data.get("to", "")).strip()
        if to:
            args["to"] = to.split()[0].capitalize()
    if name == "jouer":
        artist = str(data.get("artist", "")).strip()
        if not artist:
            return None
        args["artist"] = artist[:60]
    if name == "langue":
        lang = data.get("lang")
        # un petit modèle local voit parfois une langue partout : il faut un mot de langue
        if lang not in ("fr", "pt") or not LANG_WORDS.search(_norm(text)):
            return None
        args["lang"] = lang
    return ParsedIntent(name, args)


# « mets du PNL », « tu peux mettre Angèle », « je veux du Stromae », « toca Anitta »
PLAY_RE = re.compile(
    r"(?:^|\b)(?:tu peux |peux tu |tu pourrais |on peut |stp |s'il te plait )?"
    r"(?:mets|met|mettre|joue|jouer|lance|balance|envoie|passe|je veux|on veut|j'aimerais|"
    r"j'ai envie d'ecouter|on a envie d'ecouter|ecouter|toca|coloca|bota|quero ouvir)\s+"
    r"(?:nous |moi )?(?:un peu |un son |un titre |une chanson |quelque chose )?"
    r"(?:du |de la |des |de l'|d'|de |le |la |les )?(.{2,60})$"
)
# ce qui suit « mets / passe / on veut… » n'est pas un artiste s'il contient un mot de commande
NOT_AN_ARTIST = re.compile(
    r"\b(suivant|suivante|prochain|prochaine|la suite|danser|danse|piste|calme|pose|"
    r"plus fort|moins fort|le son|la musique|blind ?test|quiz|ambiance|portugais|francais|"
    r"replay|bilan|veto|statues?|truc|quelque chose|un peu|next)\b"
)

LANG_WORDS = re.compile(
    r"(portug|bresil|brasil|franc|langue|lingua|idioma|anglais|english|parle|fala|falar)"
)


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
    t = re.sub(
        r"^(?:he|hey|eh|ei|salut|ok)\s+(?:deezy|dizzy|dizy|disi|deezie|dizi|dizai|dizay)[\s,!.:-]*",
        "",
        t,
    ).strip()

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
    m = PLAY_RE.search(t)
    if m:
        what = re.sub(
            r"\s+(stp|svp|s'?\s?il (?:te|vous) pla[iî]t|please|por favor|deezy)$", "", m.group(1)
        ).strip(" .!?,")
        if what and not NOT_AN_ARTIST.search(what):
            return ParsedIntent("jouer", {"artist": what})
    if re.search(r"\b(passe|suivant|suivante|next|skip|zappe|pula|proxima)\b", t):
        return ParsedIntent("skip")
    if re.search(r"\b(calme|calmer|doucement|apero|chill|baisse|relaxa|mais calmo)\b", t):
        return ParsedIntent("calmer")
    if re.search(
        r"\b(danse|danser|piste|bouge|monte le son|enflamme|anima|dancar|balada|aumenta)\b", t
    ):
        return ParsedIntent("danser")
    return None


async def _play_request(party: Party, what: str, guest_id: str | None) -> None:
    """« Mets du PNL » : un titre de l'artiste demandé, juste après le titre en cours."""
    from .catalog import catalog

    dj = party.services.get("dj_voice")
    player = party.services.get("player")
    cat = catalog()
    hits = await cat.search_artists(what, limit=1) if what else []
    if not hits or player is None:
        if dj is not None:
            await dj.say("request_unknown", priority=2)
        return
    artist = hits[0]
    played = {p.track.id for p in player.timeline.played}
    if player.timeline.current:
        played.add(player.timeline.current.track.id)
    tracks = [t for t in await cat.top_tracks(artist.id, limit=8) if t.id not in played]
    if not tracks:
        if dj is not None:
            await dj.say("request_unknown", priority=2)
        return
    g = party.guests.get(guest_id or "")
    who = g.name if g else "la salle"
    await player.request_track(tracks[0], who)
    party.log("intent", f"Demande de {who} : {artist.name} (« {tracks[0].title} ») juste après")
    if dj is not None:
        await dj.say("request_queued", priority=2, artist=artist.name)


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
    elif intent.name == "jouer":
        await _play_request(party, str(intent.args.get("artist", "")), guest_id)
    elif intent.name == "skip":
        # Demande d'invité : on ne coupe jamais un titre, le suivant arrive à sa fin
        player = party.services.get("player")
        fresh = player.request_next(guest_id) if player is not None else False
        if dj is not None and fresh:
            await dj.say("skip_queued", priority=2)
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
    llm = make_llm(party.settings)
    party.services["llm"] = llm
    if isinstance(llm, OllamaLLM):
        # modèle local : chargé en mémoire et début du prompt calculé dès l'ouverture de la soirée
        async def warm() -> None:
            await llm.warmup()
            with contextlib.suppress(LLMError):
                await route_with_llm(llm, "bonsoir", [])

        # pas de boucle (création hors serveur) : tant pis, le premier appel sera plus lent
        with contextlib.suppress(RuntimeError):
            asyncio.get_running_loop().create_task(warm())

    async def on_intent_text(client: Client | None, _t: str, data: P.Msg) -> None:
        assert isinstance(data, P.IntentText)
        parsed = parse_intent(data.text)
        if parsed is None:
            try:
                parsed = await route_with_llm(
                    party.services.get("llm", llm),
                    data.text,
                    [g.name for g in party.guests.values()],
                )
            except LLMError as exc:
                log.warning("intents.llm_failed", error=str(exc))
                party.log("intent", f"LLM indisponible ({exc})", "warn")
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
