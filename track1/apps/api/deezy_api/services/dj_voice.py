"""Voix du DJ Deezy : gabarits FR/PT (≥ 15 par événement, ≤ 12 mots, jamais 2× de suite).

Émet ``dj.say`` (pour le TTS navigateur ou Gradium + ducking WebAudio) et ``dj.caption``
(sous-titres teal sur la Scène).
"""

from __future__ import annotations

import asyncio
import random
import secrets
from collections import OrderedDict
from typing import TYPE_CHECKING, Any

import structlog

from .. import protocol as P
from ..adapters.gradium import GradiumError, GradiumTTS, wav_duration_ms
from .clock import now_ms

log = structlog.get_logger()

# Répliques synthétisées par Gradium, servies par ``GET /api/tts/{id}.wav`` (mémoire, LRU)
TTS_CACHE: OrderedDict[str, bytes] = OrderedDict()
TTS_CACHE_MAX = 64
TTS_TIMEOUT_S = 6.0


def cache_tts(say_id: str, wav: bytes) -> None:
    TTS_CACHE[say_id] = wav
    TTS_CACHE.move_to_end(say_id)
    while len(TTS_CACHE) > TTS_CACHE_MAX:
        TTS_CACHE.popitem(last=False)


if TYPE_CHECKING:
    from ..party import Party

# Interjections du DJ quand la soirée chauffe (énergie > 0,72)
HYPE_FR = ["Ouais !", "Allez !", "Wouhou !", "Oh là là !", "Énorme !", "Yes !", "Ça part !"]
HYPE_PT = ["Isso aí!", "Vamos!", "Uhuu!", "Que isso!", "Demais!", "Bora!"]

# Au moins 15 gabarits FR par grand type d'événement, tous ≤ 12 mots.
TEMPLATES_FR: dict[str, list[str]] = {
    "unison_high": [
        "Vous êtes à l'unisson, la piste s'enflamme !",
        "Tout le monde sur le même temps, magnifique !",
        "Quelle synchro, vos Deezy dansent comme un seul corps !",
        "L'indice explose, ne lâchez rien maintenant !",
        "Boom, la salle entière vibre en même temps !",
        "Vous avez trouvé le groove commun, bravo la team !",
        "Les projecteurs s'alignent, vous êtes parfaits ensemble !",
        "Ça c'est de l'unisson pur jus !",
        "La piste est en fusion, gardez ce rythme !",
        "Incroyable cohésion, vos Deezy sont en transe !",
        "Même tempo, même énergie, soirée validée !",
        "On dirait une chorégraphie répétée depuis des mois !",
        "La salle ne fait plus qu'un, montez les bras !",
        "Score d'unisson au sommet, vous régalez !",
        "Synchronie totale, je pousse le son encore plus haut !",
    ],
    "track_start": [
        "On enchaîne avec {title} de {artist} !",
        "Place à {artist}, tout le monde bouge !",
        "C'est parti pour {title}, montez le niveau !",
        "Voici {artist} pour garder le rythme !",
        "En piste sur {title}, ça va vibrer !",
        "Nouveau son : {title} par {artist} !",
        "On passe la vitesse supérieure avec {artist} !",
        "Celui-là va mettre tout le monde d'accord : {artist} !",
        "Transition calée, bonjour {title} !",
        "Montez l'énergie, voilà {artist} !",
        "Vos goûts ont parlé : {title} !",
        "C'est l'heure de {artist}, lâchez-vous !",
        "Prochaine vague musicale : {title} !",
        "On envoie {artist} direct sur la piste !",
        "Préparez les jambes, voici {title} !",
    ],
    "ambiance_piste": [
        "Fin de l'apéro, place à la piste de danse !",
        "La salle se lève, on passe en mode piste !",
        "On monte le son, c'est l'heure de danser !",
        "Les verres posés, tout le monde sur la piste !",
        "L'énergie grimpe, je lâche les chevaux !",
        "Mode piste activé, montrez ce que vous savez faire !",
        "Ça bouge trop bien pour rester assis, on danse !",
        "Les lumières s'allument, la vraie soirée commence !",
        "Vous voulez du rythme ? Mode piste enclenché !",
        "Fini les discussions, place au tempo !",
        "On pousse les basses, la piste est à vous !",
        "Le salon devient un club, c'est parti !",
        "L'échauffement est fini, on passe aux choses sérieuses !",
        "Tout le monde debout, mode piste lancé !",
        "Je monte le volume, faites trembler le sol !",
    ],
    "ambiance_apero": [
        "On baisse un peu le son pour discuter tranquille.",
        "Pause apéro, profitez-en pour reprendre votre souffle.",
        "Mode apéro activé, ambiance douce et chaleureuse.",
        "Je calme le tempo, la piste attendra un peu.",
        "Petite respiration musicale, servez-vous un verre !",
        "On repasse en douceur pour laisser parler la salle.",
        "Ambiance chill, parfait pour papoter entre amis.",
        "Le volume descend, profitez du moment ensemble.",
        "Mode salon activé, je vous prépare la suite.",
        "On ralentit la cadence, tout en douceur.",
        "Petite pause fraîcheur avant le prochain pic !",
        "Ambiance apéro, les vrais artistes en fond sonore.",
        "Je baisse d'un cran, racontez-vous vos meilleures anecdotes.",
        "Tempo cool, la soirée ne fait que commencer.",
        "On respire un coup en mode apéro.",
    ],
    "dropout_rescue": [
        "Celui-là, c'est pour {name}, reviens sur la piste !",
        "Allez {name}, ce son est choisi juste pour toi !",
        "{name}, ton Deezy t'attend, ce titre va te réveiller !",
        "Spéciale {name} dans les enceintes, on ne te lâche pas !",
        "Pour ramener {name} avec nous, voici son artiste !",
        "{name}, interdiction de rester assis sur celui-là !",
        "Cadeau pour {name}, viens danser avec le groupe !",
        "On remet {name} dans le rythme tout de suite !",
        "Hey {name}, celui-là est dans tes favoris !",
        "Rattrapage express pour {name}, debout !",
        "Ton Deezy se relève {name}, rejoins la vague !",
        "On t'a vu décrocher {name}, tiens, ton son !",
        "Mission sauvetage pour {name}, c'est parti !",
        "{name}, ce morceau porte ton prénom !",
        "Allez {name}, viens remettre le feu avec nous !",
    ],
    "blindtest_start": [
        "Mode Blindé ! Qui dégaine le plus vite ?",
        "C'est l'heure du blind test, ouvrez bien les oreilles !",
        "Place au jeu : le premier qui trouve gagne !",
        "Blind test lancé, que le meilleur gagne !",
        "Affûtez vos réflexes, le blind test démarre !",
        "Qui connaît vraiment sa musique ce soir ?",
        "Top départ du blind test, pas de pitié !",
        "Plateau prêt, micros ouverts, blind test !",
        "Voyons qui mérite la couronne du blind test !",
        "Prêts ? Le blind test commence maintenant !",
        "C'est parti pour cinq manches de feu !",
        "Montrez votre culture musicale, blind test !",
        "Attention au chrono, le blind test est ouvert !",
        "Buzzer en main ou à la voix, on joue !",
        "Qui va humilier ses amis au blind test ?",
    ],
    "blindtest_win": [
        "Bien joué {name}, rapide comme l'éclair !",
        "Point pour {name}, quelle oreille !",
        "{name} rafle la manche haut la main !",
        "Bravo {name}, personne n'a eu le temps de réagir !",
        "Imparable {name}, les points pleuvent !",
        "{name} domine le plateau sur celle-là !",
        "Exact {name}, culture musicale validée !",
        "Boom, {name} met tout le monde d'accord !",
        "Trop fort {name}, tu connais tes classiques !",
        "Et c'est {name} qui empoche la mise !",
        "Réflexe de champion signé {name} !",
        "{name} fait grimper son score !",
        "Joli coup {name}, la couronne se rapproche !",
        "Sans hésiter, {name} marque le point !",
        "Propre et net, bien vu {name} !",
    ],
    "blindtest_wrong": [
        "Raté {name}, moins vingt points !",
        "Aïe {name}, ce n'était pas ça !",
        "Dommage {name}, tente encore ta chance !",
        "Mauvaise piste {name}, concentre-toi !",
        "Oups {name}, la musique t'a piégé !",
        "Non {name}, les autres peuvent encore voler !",
        "Faux départ {name}, moins vingt !",
        "Perdu {name}, écoute bien le refrain !",
        "Presque {name}, mais pas cette fois !",
        "Raté {name}, ton Deezy rougit un peu !",
        "Nope {name}, essaie encore !",
        "Mauvaise réponse {name}, garde le rythme !",
        "Pas du tout {name}, qui prend la main ?",
        "C'est à côté {name}, dommage !",
        "Aïe aïe {name}, la punition tombe !",
    ],
    "chorus": [
        "Toute la salle chante en chœur, quel moment !",
        "La chorale est lancée, chantez plus fort !",
        "Moment gravé pour le replay, magnifique chœur !",
        "Vous chantez tous ensemble, j'adore !",
        "Chorale validée, les voisins vont adorer !",
        "Quelle voix collective, continuez !",
        "Le refrain en chœur, ça donne des frissons !",
        "Plus fort sur le refrain, la salle est en feu !",
        "Bravo la chorale, bonus d'unisson !",
        "Un vrai concert dans le salon !",
        "Tout le monde connaît les paroles par cœur !",
        "Génial ce chœur, gardez le souffle !",
        "La voix de la salle fait grimper l'indice !",
        "On dirait un stade, bravo !",
        "Refrain repris en chœur, moment mythique !",
    ],
    "dedication": [
        "Dédicace spéciale pour {name}, c'est cadeau !",
        "Ce morceau est dédicacé à {name} !",
        "Un petit mot doux en musique pour {name} !",
        "Radio Deezy envoie de l'amour à {name} !",
        "Spéciale dédicace pour {name}, profite !",
        "La piste lève son verre à {name} !",
        "Dédicace validée pour {name}, bonne écoute !",
        "Ce son arrive tout droit pour {name} !",
        "À toi {name}, ce morceau t'appartient !",
        "Big up à {name} sur la prochaine vague !",
        "Une pensée musicale pour {name} !",
        "Dédicace en direct pour {name} !",
        "Tout le monde applaudit {name} !",
        "C'est ton moment {name}, savoure !",
        "Dédicace enregistrée pour {name}, ça arrive !",
    ],
    "veto": [
        "Veto validé par la salle, on change de son !",
        "La démocratie a parlé, titre suivant !",
        "Votre veto passe, je cale la transition !",
        "Message reçu, on passe au morceau d'après !",
        "Le peuple a voté, next !",
        "Veto accepté, je vous trouve mieux tout de suite !",
        "Pas convaincus ? On enchaîne immédiatement !",
        "La salle décide, changement de disque !",
        "Joker posé, nouvelle vibe en approche !",
        "Bien reçu, on zappe celui-là !",
        "Transition express demandée par la salle !",
        "Veto collectif, je relance la machine !",
        "D'accord, on change d'ambiance direct !",
        "Votre voix compte, titre suivant en piste !",
        "Next validé, préparez-vous !",
    ],
    "statues_start": [
        "Statues musicales ! Dès que ça coupe, plus personne ne bouge !",
        "Mode statues : dansez fort et figez-vous au stop !",
        "Attention, l'accéléromètre vous surveille, statues !",
        "Prêts pour les statues musicales ? En piste !",
        "Dansez, puis figez-vous comme des statues !",
        "Le moindre tremblement sera repéré, statues !",
        "C'est parti pour les statues musicales !",
        "Gardez l'équilibre, le silence arrive vite !",
        "Statues lancées, ne clignez même pas des yeux !",
        "Bougez tant que ça joue, stop au silence !",
        "Qui tiendra la pose la plus folle ?",
        "Statues musicales, votre téléphone est l'arbitre !",
        "En piste pour les statues, soyez vifs !",
        "Dansez bien, le gel approche !",
        "Mode statues activé, bonne chance à tous !",
    ],
    "generic": [
        "Bien reçu, je m'en occupe tout de suite !",
        "Compris, Deezy est aux platines !",
        "C'est noté, on ajuste la soirée !",
        "Parfait, je cale ça sur la prochaine mesure !",
        "Message reçu cinq sur cinq !",
        "À vos ordres, la soirée continue !",
        "C'est parti, laissez-moi mixer ça !",
        "Bien entendu, je m'adapte à la salle !",
        "Nickel, je lance ça maintenant !",
        "D'accord, on fait comme ça !",
        "Ok la team, c'est dans la boîte !",
        "Reçu, Deezy assure le tempo !",
        "Ça marche, gardez l'énergie !",
        "Validé, on ne coupe pas le rythme !",
        "Top, c'est enclenché !",
    ],
}

TEMPLATES_PT: dict[str, list[str]] = {
    "unison_high": [
        "Vocês estão em uníssono, a pista pegou fogo!",
        "Todo mundo no mesmo ritmo, incrível!",
        "Sincronia total, seus Deezy dançam juntos!",
        "O índice explodiu, não parem agora!",
        "A sala inteira vibra junto, show!",
    ],
    "track_start": [
        "Agora na pista: {title} de {artist}!",
        "Solta o som com {artist}!",
        "Próxima faixa: {title}, todo mundo dançando!",
        "Aumenta a energia com {artist}!",
        "Transição cravada, chegou {title}!",
    ],
    "ambiance_piste": [
        "Hora de dançar, modo pista ativado!",
        "Todo mundo de pé, o som subiu!",
        "A pista é de vocês, bora dançar!",
    ],
    "ambiance_apero": [
        "Baixando o som para conversar tranquilo.",
        "Pausa no ritmo, modo aperitivo ativado.",
        "Clima leve para recarregar as energias.",
    ],
    "dropout_rescue": [
        "Essa é para {name}, volta pra pista!",
        "Vem {name}, escolhi seu som favorito!",
        "{name}, seu Deezy está te chamando!",
    ],
    "blindtest_start": [
        "Modo Blind Test! Quem acerta primeiro?",
        "Valendo pontos, ouvidos bem abertos!",
        "Começou o desafio musical, boa sorte!",
    ],
    "blindtest_win": [
        "Mandou bem {name}, super rápido!",
        "Ponto para {name}, que ouvido!",
        "Acertou em cheio {name}!",
    ],
    "blindtest_wrong": [
        "Quase {name}, menos vinte pontos!",
        "Não foi dessa vez {name}!",
        "Errou {name}, tente de novo!",
    ],
    "chorus": [
        "Todo mundo cantando em coro, lindo demais!",
        "Que coral incrível na sala!",
    ],
    "dedication": [
        "Dedicatória especial para {name}!",
        "Essa música vai direto para {name}!",
    ],
    "veto": [
        "Veto aceito, vamos para a próxima!",
        "A sala decidiu, trocando de faixa!",
    ],
    "statues_start": [
        "Estátua musical! Quando parar, ninguém se mexe!",
        "Modo estátua ativado, atenção ao silêncio!",
    ],
    "generic": [
        "Entendido, deixa com o Deezy!",
        "Fechado, ajustando a festa agora!",
        "Beleza, vamos nessa!",
    ],
}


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
        self._last_hype = ""

    def gradium_tts(self) -> GradiumTTS | None:
        s = self.party.settings
        if s.tts != "gradium" or not s.gradium_api_key:
            return None
        if self._tts is None:
            self._tts = GradiumTTS(s.gradium_api_key, s.gradium_voice_id_fr, s.gradium_voice_id_pt)
        return self._tts

    def energy(self, event: str = "generic") -> float:
        """Excitation du DJ (0,35 à 1) liée à l'ambiance de la soirée.

        Indice d'unisson (la salle bouge ensemble), ambiance (apéro / piste), énergie cible de la
        courbe de soirée, et un coup de boost pour les moments forts (blind test, refrain, dédicace).
        """
        e = 0.45
        unisson = self.party.services.get("unisson")
        if unisson is not None:
            e += 0.3 * max(0.0, min(1.0, unisson.u100() / 100.0))
        e += 0.15 if self.party.ambiance == "piste" else -0.05
        curve = self.party.services.get("party_curve")
        if curve is not None:
            e += 0.15 * (float(curve.target_energy) - 0.5)
        if event.startswith(("blindtest", "unison", "chorus", "dedication", "statues")):
            e += 0.15
        if self.party.mode == "blindtest":
            e += 0.1
        return round(max(0.35, min(1.0, e)), 3)

    def hype(self, line: str, lang: P.Lang, energy: float) -> str:
        """Quand ça chauffe, le DJ lance une interjection avant sa phrase (jamais deux fois de suite)."""
        if energy < 0.72 or self._rng.random() > (energy - 0.55) * 1.6:
            return line
        bank = HYPE_PT if lang == "pt" else HYPE_FR
        choices = [h for h in bank if h != self._last_hype] or bank
        h = self._rng.choice(choices)
        self._last_hype = h
        return f"{h} {line}"

    async def synthesize(
        self, say_id: str, line: str, lang: P.Lang, energy: float | None = None
    ) -> tuple[str, int] | None:
        """Synthèse Gradium ; renvoie (url, durée ms) ou None (repli voix du navigateur)."""
        tts = self.gradium_tts()
        if tts is None:
            return None
        try:
            wav = await asyncio.wait_for(tts.synthesize(line, lang, energy), timeout=TTS_TIMEOUT_S)
        except (TimeoutError, GradiumError, OSError) as exc:
            log.warning("dj_voice.tts_failed", error=type(exc).__name__)
            self.party.log(
                "dj", f"Gradium TTS indisponible ({type(exc).__name__}), voix navigateur", "warn"
            )
            return None
        cache_tts(say_id, wav)
        return f"/api/tts/{say_id}.wav", wav_duration_ms(wav) or 0

    def pick_line(self, event: str, lang: P.Lang, **ctx: Any) -> str:
        bank = TEMPLATES_PT if lang == "pt" else TEMPLATES_FR
        lines = bank.get(event) or TEMPLATES_FR.get(event) or TEMPLATES_FR["generic"]
        key = f"{lang}:{event}"
        prev = self._last_line.get(key)
        choices = [line for line in lines if line != prev] or lines
        raw = self._rng.choice(choices)
        self._last_line[key] = raw
        try:
            return raw.format(**ctx)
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
        if not text:  # les phrases imposées (console, LLM) restent telles quelles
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
            engine = "gradium"
            audio_url, real_ms = synth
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

    async def on_track_started(evt: dict[str, Any]) -> None:
        tl = party.services.get("timeline")
        cur = tl.current if tl else None
        if cur is not None and party.mode == "party":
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

    party.bus.subscribe("ambiance.changed", on_ambiance)
    party.bus.subscribe("dropout.rescue", on_rescue)
    party.bus.subscribe("track.started", on_track_started)
    party.bus.subscribe("console.command", on_console)
