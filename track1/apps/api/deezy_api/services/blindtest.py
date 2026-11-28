"""Service Mode Blindé (blind test complet, 5 manches + Fredonne-le, arbitrage temps serveur)."""

from __future__ import annotations

import asyncio
import random
import re
import time
import unicodedata
from dataclasses import dataclass
from typing import Any, Literal

import structlog
from rapidfuzz import fuzz

from .. import protocol as P
from ..adapters.catalog_base import Track
from ..party import Client, Party
from ..settings import get_settings
from .catalog import catalog

SDK_TRANSITION_S = 2.5


def round_offset_ms(rtype: str, track: Track) -> int:
    """Point de départ de l'extrait : le début pour l'intro éclair, sinon le cœur du titre.

    Avec le lecteur SDK (titres complets), on démarre vers 35 % du titre (refrain probable) ;
    avec les extraits 30 s, l'extrait est déjà pris au milieu du morceau.
    """
    if rtype == "intro_eclair" or get_settings().player != "sdk" or track.duration <= 60:
        return 0
    return int(track.duration * 1000 * 0.35)


def now_ms() -> int:
    return int(time.time() * 1000)


log = structlog.get_logger()

RoundType = Literal["classique", "intro_eclair", "a_qui", "annee", "duel", "fredonne"]

ROUND_SEQUENCE: list[RoundType] = [
    "classique",
    "intro_eclair",
    "a_qui",
    "annee",
    "duel",
]

ROUND_LABELS: dict[RoundType, str] = {
    "classique": "Classique",
    "intro_eclair": "Intro éclair",
    "a_qui": "À qui est ce son ?",
    "annee": "L'année",
    "duel": "Duel final",
    "fredonne": "Fredonne-le",
}

ROUND_QUESTIONS: dict[RoundType, str] = {
    "classique": "Titre ou artiste ?",
    "intro_eclair": "Plus vite tu trouves, plus ça rapporte !",
    "a_qui": "À quel invité appartient ce morceau ?",
    "annee": "En quelle année est sorti ce titre ?",
    "duel": "Duel au sommet : points doublés !",
    "fredonne": "Devine le morceau fredonné !",
}

ARBITRATION_MS = 1200


PHONETIC_MIN = 85


def _phon(text: str) -> str:
    """Clé de prononciation française simplifiée (sans espaces, ni h muet, ni doubles lettres)."""
    s = _norm(text).replace(" ", "")
    for a, b in (("eau", "o"), ("ph", "f"), ("qu", "k"), ("ou", "u"), ("au", "o"), ("y", "i")):
        s = s.replace(a, b)
    s = re.sub(r"c(?=[aou])", "k", s)
    s = s.replace("h", "")
    s = re.sub(r"(.)\1+", r"\1", s)
    return s.rstrip("e") if len(s) > 4 else s


def _name_score(guess: str, target: str) -> int:
    """Score d'un nom (titre ou artiste) : tous ses mots doivent se retrouver dans la réponse.

    ``token_set_ratio`` seul donne 86 à « Mister V » pour « Mister You » (mot commun « mister »).
    """
    if not target:
        return 0
    score = int(fuzz.token_set_ratio(guess, target))
    words = [w for w in target.split() if len(w) >= 2]
    gwords = guess.split()
    covered = all(any(fuzz.ratio(w, gw) >= 75 for gw in gwords) for w in words)
    if covered:
        return score
    whole = int(fuzz.ratio(guess, target))
    return whole if whole >= 85 else min(whole, 60)  # un mot manque : il faut être très proche


def _phon_score(guess: str, target: str) -> int:
    pg, pt = _phon(guess), _phon(target)
    if len(pt) < 4 or not pg:
        return 0
    # la réponse peut contenir d'autres mots (« c'est Mysterio ») : comparaison partielle
    return int(fuzz.ratio(pg, pt) if len(pg) <= len(pt) + 2 else fuzz.partial_ratio(pt, pg))


def _norm(text: str) -> str:
    s = unicodedata.normalize("NFKD", text)
    s = "".join(c for c in s if not unicodedata.combining(c)).lower()
    s = re.sub(r"\((?:feat\.?|ft\.?|remaster|remix|radio edit|version)[^)]*\)", " ", s)
    s = re.sub(r"[^a-z0-9\s]", " ", s)
    # Retire articles courants en début de chaîne
    s = re.sub(r"\b(le|la|les|l|un|une|des|the|a|an|o|os|as)\b", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def match_answer(
    guess: str,
    *,
    round_type: RoundType,
    title: str,
    artist: str,
    year: int | None = None,
    owner_name: str | None = None,
    owner_names: list[str] | None = None,
    decoys: list[tuple[str, str]] | None = None,
) -> tuple[bool, int]:
    """Valide une réponse de blind test. Retourne (correct, quality_bonus)."""
    g = _norm(guess)
    if not g:
        return False, 0

    if round_type == "annee":
        m = re.search(r"\b(19\d{2}|20[0-3]\d)\b", guess)
        if not m or year is None:
            return False, 0
        guessed_year = int(m.group(1))
        diff = abs(guessed_year - year)
        if diff == 0:
            return True, 50
        if diff == 1:
            return True, 0
        return False, 0

    if round_type == "a_qui":
        names = [n for n in (owner_names or ([owner_name] if owner_name else [])) if n]
        if not names:
            return False, 0
        best_owner = max(fuzz.token_set_ratio(g, _norm(n)) for n in names)
        return (best_owner >= 78, 0)

    nt = _norm(title)
    na = _norm(artist)
    st = _name_score(g, nt)
    sa = _name_score(g, na)
    best = max(st, sa)
    if best < 74:
        # repli phonétique : la transcription écrit ce qu'elle entend (« Mysterio » pour
        # « Mister You ») ; on compare la prononciation, avec un seuil strict
        ps = max(_phon_score(g, nt), _phon_score(g, na))
        if ps < PHONETIC_MIN:
            return False, 0
        st, sa = _phon_score(g, nt), _phon_score(g, na)
        best = ps

    # Vérification leurres : si un autre titre/artiste du catalogue matche nettement mieux, rejeter
    if decoys:
        for dt, da in decoys:
            ndt, nda = _norm(dt), _norm(da)
            if ndt == nt and nda == na:
                continue
            ds = max(
                fuzz.token_set_ratio(g, ndt) if ndt else 0,
                fuzz.token_set_ratio(g, nda) if nda else 0,
            )
            if ds >= best + 10:
                return False, 0

    both = st >= 74 and sa >= 74 and nt != na
    return True, (50 if both else 0)


@dataclass
class _PendingHit:
    guest_id: str
    answer_ts: float
    quality_bonus: int
    text: str


class BlindtestService:
    def __init__(self, party: Party) -> None:
        self.party = party
        self.state = P.BlindtestState()
        self.scores: dict[str, P.ScoreLine] = {}
        self._task: asyncio.Task[None] | None = None
        self._round_track: Track | None = None
        self._round_owner: tuple[str, str] | None = None
        self._round_owners: list[tuple[str, str]] = []
        self._round_start_ms: int = 0
        self._round_resolved = asyncio.Event()
        self._hits: list[_PendingHit] = []
        self._arb_task: asyncio.Task[None] | None = None
        self._vad_start: dict[str, float] = {}
        self._used_tracks: set[int] = set()
        self._history_winner: str | None = None
        self._bg_tasks: set[asyncio.Task[None]] = set()

    def winner(self) -> P.ScoreLine | None:
        if not self.scores:
            return None
        ordered = sorted(self.scores.values(), key=lambda s: s.score, reverse=True)
        return ordered[0] if ordered and ordered[0].score > 0 else None

    def _sync_scores(self) -> None:
        for gid, g in self.party.guests.items():
            if gid not in self.scores:
                self.scores[gid] = P.ScoreLine(guest_id=gid, name=g.name)
            else:
                self.scores[gid].name = g.name
        self.state.scores = sorted(self.scores.values(), key=lambda s: s.score, reverse=True)

    async def _broadcast(self) -> None:
        self._sync_scores()
        await self.party.broadcast("game.blindtest", P.GameBlindtest(state=self.state))

    async def start(
        self, total_rounds: int = 5, round_types: list[RoundType] | None = None
    ) -> None:
        if not self.party.flags.get("blindtest", True):
            return
        if self._task and not self._task.done():
            self._task.cancel()
        self.scores = {
            gid: P.ScoreLine(guest_id=gid, name=g.name) for gid, g in self.party.guests.items()
        }
        self._used_tracks.clear()
        self.party.mode = "blindtest"
        await self.party.broadcast(
            "mode.change",
            P.ModeChange(mode="blindtest", ambiance=self.party.ambiance, reason="blindtest"),
        )
        seq = round_types or ROUND_SEQUENCE[: max(1, min(total_rounds, len(ROUND_SEQUENCE)))]
        self.state = P.BlindtestState(
            phase="intro",
            round=0,
            total_rounds=len(seq),
            round_type=seq[0],
            round_label=ROUND_LABELS[seq[0]],
            question="Préparez vos buzzers !",
            scores=list(self.scores.values()),
        )
        await self._broadcast()
        await self.party.bus.publish("dj.request", {"event": "blindtest_start", "priority": 2})
        self.party.log("blindtest", f"Mode Blindé lancé ({len(seq)} manches)")
        self._task = asyncio.create_task(self._run_game(seq))

    async def stop(self) -> None:
        if self._task and not self._task.done():
            self._task.cancel()
        if self._arb_task and not self._arb_task.done():
            self._arb_task.cancel()
        self.state = P.BlindtestState(phase="idle")
        self.party.mode = "party"
        await self.party.broadcast(
            "mode.change",
            P.ModeChange(mode="party", ambiance=self.party.ambiance, reason="blindtest_end"),
        )
        await self._broadcast()
        await self.party.broadcast("state.snapshot", self.party.snapshot())

    def _pick_track_for_round(self, rtype: RoundType) -> tuple[Track | None, list[tuple[str, str]]]:
        cat = catalog()
        all_tracks = list(cat.db.tracks.values())
        tracks = [t for t in all_tracks if t.id not in self._used_tracks]
        if not tracks:
            tracks = all_tracks
        if not tracks:
            return None, []

        if rtype == "a_qui":
            by_track: list[tuple[Track, list[tuple[str, str]]]] = []
            for t in tracks:
                owners: list[tuple[str, str]] = []
                for gid, g in self.party.guests.items():
                    liked_ids = set(g.liked_ids)
                    liked_names = {a.name.lower() for a in g.public.liked if a.name}
                    if t.artist_id in liked_ids or t.artist_name.lower() in liked_names:
                        owners.append((gid, g.name))
                if owners:
                    by_track.append((t, owners))
            if by_track:
                # Privilégier un titre aimé par un seul invité ; sinon accepter tous les propriétaires
                unique = [item for item in by_track if len(item[1]) == 1]
                t, owners = random.choice(unique or by_track)
                self._used_tracks.add(t.id)
                return t, owners
            # Repli si aucun invité n'a encore choisi d'artiste présent au catalogue
            if self.party.guests:
                gid, g = random.choice(list(self.party.guests.items()))
                t = random.choice(tracks)
                self._used_tracks.add(t.id)
                return t, [(gid, g.name)]

        if rtype == "annee":
            with_year = [t for t in tracks if t.release_year]
            if with_year:
                t = random.choice(with_year)
                self._used_tracks.add(t.id)
                return t, []

        t = random.choice(tracks)
        self._used_tracks.add(t.id)
        return t, []

    async def _run_game(self, seq: list[RoundType]) -> None:
        try:
            await asyncio.sleep(2.2)
            for idx, rtype in enumerate(seq, start=1):
                await self._run_round(idx, len(seq), rtype)
            await self._finish_game()
        except asyncio.CancelledError:
            return

    async def _run_round(self, idx: int, total: int, rtype: RoundType) -> None:
        track, owners = self._pick_track_for_round(rtype)
        if not track:
            return
        self._round_track = track
        self._round_owners = owners
        self._round_owner = owners[0] if owners else None
        self._hits = []
        self._vad_start.clear()
        self._round_resolved.clear()
        self._round_start_ms = now_ms()
        if self._arb_task and not self._arb_task.done():
            self._arb_task.cancel()

        eligible: list[str] | None = None
        if rtype == "duel" and len(self.party.guests) >= 2:
            self._sync_scores()
            eligible = [s.guest_id for s in self.state.scores[:2]]

        if rtype == "intro_eclair":
            # annonce la manche avant le titre : la Scène coupe le son, l'intro ne fuit pas
            # pendant le fondu ; l'extrait de 1 s sera joué dès que le titre démarre
            self.state = self.state.model_copy(
                update={
                    "phase": "intro",
                    "round": idx,
                    "total_rounds": total,
                    "round_type": rtype,
                    "round_label": ROUND_LABELS[rtype],
                    "question": ROUND_QUESTIONS[rtype],
                    "clip_seconds": 1.0,
                }
            )
            await self._broadcast()
        # Lance le morceau côté lecteur via la commande reconnue par player.py
        await self.party.bus.publish(
            "console.command",
            {
                "cmd": "track.force",
                "args": {"trackId": track.id, "offsetMs": round_offset_ms(rtype, track)},
            },
        )
        if get_settings().player == "sdk":
            # lecteur SDK : le titre arrive après un fondu ; la manche (et son chrono) ne
            # commence que quand il est audible, sinon le palier « 1 s » serait déjà passé
            await asyncio.sleep(SDK_TRANSITION_S)
        self._round_start_ms = now_ms()  # le chrono part quand le titre est audible

        duration_s = 14.0 if get_settings().demo_mode else 20.0
        clip_s: float | None = 1.0 if rtype == "intro_eclair" else None
        deadline = now_ms() + int(duration_s * 1000)

        self.state = P.BlindtestState(
            phase="listening",
            round=idx,
            total_rounds=total,
            round_type=rtype,
            round_label=ROUND_LABELS[rtype],
            question=ROUND_QUESTIONS[rtype],
            clip_seconds=clip_s,
            deadline_ts=deadline,
            scores=self.state.scores,
            eligible=eligible,
            speaking=[],
            winner_id=None,
            reveal=None,
            last_wrong=None,
        )
        await self._broadcast()

        # Planifie des réponses d'invités simulés si présents
        sim_tasks = self._schedule_simulated_answers(eligible)

        # Paliers Intro éclair (1s -> 3s -> 5s)
        palier_task: asyncio.Task[None] | None = None
        if rtype == "intro_eclair":
            palier_task = asyncio.create_task(self._intro_eclair_steps())

        try:
            await asyncio.wait_for(self._round_resolved.wait(), timeout=duration_s)
        except TimeoutError:
            pass
        finally:
            if palier_task and not palier_task.done():
                palier_task.cancel()
            for t in sim_tasks:
                if not t.done():
                    t.cancel()

        # Révélation
        self.state.phase = "reveal"
        owner_label = ", ".join(name for _, name in owners) if owners else None
        self.state.reveal = P.Reveal(
            title=track.title,
            artist=track.artist_name,
            cover=track.cover,
            year=track.release_year,
            answer=owner_label
            if rtype == "a_qui" and owner_label
            else (
                str(track.release_year)
                if rtype == "annee" and track.release_year
                else track.artist_name
            ),
            owner_name=owner_label,
        )
        await self._broadcast()
        await asyncio.sleep(3.5 if get_settings().demo_mode else 4.5)

    async def _intro_eclair_steps(self) -> None:
        try:
            await asyncio.sleep(3.0)
            if self.state.phase in ("listening", "answering"):
                self.state.clip_seconds = 3.0
                await self._broadcast()
            await asyncio.sleep(3.5)
            if self.state.phase in ("listening", "answering"):
                self.state.clip_seconds = 5.0
                await self._broadcast()
        except asyncio.CancelledError:
            return

    def _schedule_simulated_answers(self, eligible: list[str] | None) -> list[asyncio.Task[None]]:
        sim_svc = self.party.services.get("simulator")
        if not sim_svc or not getattr(sim_svc, "sims", None):
            return []
        sim_ids = [
            gid
            for gid in sim_svc.sims
            if gid in self.party.guests and (eligible is None or gid in eligible)
        ]
        if not sim_ids:
            return []
        random.shuffle(sim_ids)
        tasks: list[asyncio.Task[None]] = []
        for idx, gid in enumerate(sim_ids[:2]):
            correct = idx == 1 or random.random() < 0.72
            delay = random.uniform(2.2, 4.5) if idx == 0 else random.uniform(4.2, 7.0)
            tasks.append(asyncio.create_task(self._sim_reply(gid, correct, delay)))
        return tasks

    async def _sim_reply(self, guest_id: str, correct: bool, delay: float) -> None:
        try:
            await asyncio.sleep(delay)
            if self.state.phase not in ("listening", "answering") or not self._round_track:
                return
            t = self._round_track
            if correct:
                if self.state.round_type == "a_qui" and self._round_owner:
                    ans = self._round_owner[1]
                elif self.state.round_type == "annee" and t.release_year:
                    ans = str(t.release_year)
                else:
                    ans = t.artist_name
            else:
                ans = "Jul" if t.artist_name.lower() != "jul" else "ABBA"
            ts = float(now_ms())
            await self.handle_answer(guest_id, P.GameAnswer(text=ans, ts=ts, vad_start_ts=ts - 180))
        except asyncio.CancelledError:
            return

    async def _finish_game(self) -> None:
        self._sync_scores()
        self.state.phase = "final"
        w = self.winner()
        self.state.winner_id = w.guest_id if w else None
        self._history_winner = w.name if w else None
        if w:
            deezy_svc = self.party.services.get("deezy")
            if deezy_svc:
                deezy_svc.award_xp(w.guest_id, 60)
            await self.party.bus.publish(
                "dj.request",
                {"event": "blindtest_win", "name": w.name, "priority": 2},
            )
            self.party.log("blindtest", f"Vainqueur du Blindé : {w.name} ({w.score} pts)")
        await self._broadcast()
        await asyncio.sleep(6.0 if get_settings().demo_mode else 10.0)
        self.state = P.BlindtestState(phase="idle")
        await self._broadcast()
        self.party.mode = "party"
        await self.party.broadcast(
            "mode.change",
            P.ModeChange(mode="party", ambiance=self.party.ambiance, reason="blindtest_done"),
        )
        await self.party.broadcast("state.snapshot", self.party.snapshot())

    def _bound_ts(self, claimed_ts: float | None, *, max_skew_ms: float = 400.0) -> float:
        """Borne un horodatage client autour de l'heure serveur (anti-antidatage)."""
        srv_now = float(now_ms())
        floor = max(float(self._round_start_ms), srv_now - max_skew_ms)
        if claimed_ts is None:
            return srv_now
        return max(floor, min(srv_now, float(claimed_ts)))

    async def handle_buzz(self, guest_id: str, msg: P.GameBuzz) -> None:
        if self.state.phase not in ("listening", "answering"):
            return
        if self.state.eligible and guest_id not in self.state.eligible:
            return
        if guest_id not in self._vad_start:
            self._vad_start[guest_id] = self._bound_ts(msg.ts)
        if guest_id not in self.state.speaking:
            self.state.speaking = [*self.state.speaking, guest_id]
        self.state.phase = "answering"
        await self._broadcast()

    async def handle_vad(self, guest_id: str, msg: P.VoiceVad) -> None:
        if self.state.phase not in ("listening", "answering"):
            return
        if msg.event == "start":
            if guest_id not in self._vad_start:
                self._vad_start[guest_id] = self._bound_ts(msg.ts)
            if guest_id not in self.state.speaking:
                self.state.speaking = [*self.state.speaking, guest_id]
                await self._broadcast()
        elif guest_id in self.state.speaking:
            self.state.speaking = [g for g in self.state.speaking if g != guest_id]
            await self._broadcast()

    def attribute_room_answer(self, text: str) -> tuple[str | None, str]:
        """Réponse entendue par le micro de l'écran : qui l'a dite ?

        Gradium n'identifie pas les voix (pas de reconnaissance du locuteur) : on prend
        l'invité dont le prénom est prononcé (« Tom : Stromae »), sinon celui qui a buzzé en
        dernier sur son téléphone pendant la manche. Renvoie (invité, réponse sans le prénom).
        """

        def n(x: str) -> str:
            d = unicodedata.normalize("NFKD", x.lower())
            return "".join(c for c in d if not unicodedata.combining(c))

        words = re.findall(r"[\w'-]+", text)
        norm_words = [n(w) for w in words]
        for gid, g in self.party.guests.items():
            if g.public.kind == "radio" or not g.name:
                continue
            first = n(g.name.split()[0])
            if first in norm_words:
                i = norm_words.index(first)
                rest = " ".join(words[:i] + words[i + 1 :])
                rest = re.sub(r"^(c'?est|dit|repond|:|,|\s)+", "", rest, flags=re.I).strip()
                return gid, rest or text
        if self.state.speaking:
            return self.state.speaking[-1], text
        return None, text

    async def handle_room_answer(self, text: str, ts: float) -> bool:
        """Réponse captée par le micro de la Scène (pas de téléphone) : attribuée puis jugée."""
        if self.state.phase not in ("listening", "answering") or not self._round_track:
            return False
        gid, answer = self.attribute_room_answer(text)
        if gid is None:
            self.party.log("blindtest", f"Réponse de la salle sans prénom : « {text} »")
            return False
        self.party.log(
            "blindtest", f"Micro de la Scène : « {text} » → {self.party.guests[gid].name}"
        )
        await self.handle_answer(gid, P.GameAnswer(text=answer, ts=ts, vad_start_ts=ts))
        return True

    async def handle_answer(self, guest_id: str, msg: P.GameAnswer) -> None:
        if self.state.phase not in ("listening", "answering") or not self._round_track:
            return
        if self.state.eligible and guest_id not in self.state.eligible:
            return
        guest = self.party.guests.get(guest_id)
        gname = guest.name if guest else "Invité"
        t = self._round_track
        cat = catalog()
        decoys = [(tr.title, tr.artist_name) for tr in list(cat.db.tracks.values())[:40]]

        ok, quality_bonus = match_answer(
            msg.text,
            round_type=self.state.round_type,
            title=t.title,
            artist=t.artist_name,
            year=t.release_year,
            owner_name=self._round_owner[1] if self._round_owner else None,
            owner_names=[name for _, name in self._round_owners] or None,
            decoys=decoys,
        )
        if not ok:
            self._vad_start.pop(guest_id, None)
            if guest_id in self.state.speaking:
                self.state.speaking = [g for g in self.state.speaking if g != guest_id]
            if guest_id in self.scores:
                self.scores[guest_id].streak = 0
                self.scores[guest_id].delta = 0
            self.state.last_wrong = f"{gname} : « {msg.text.strip()} »"
            await self.party.bus.publish(
                "dj.request", {"event": "blindtest_wrong", "name": gname, "priority": 1}
            )
            await self._broadcast()
            return

        # Priorité à l'horodatage serveur enregistré au buzz/VAD ; sinon horodatage borné côté serveur
        answer_ts = self._vad_start.get(guest_id)
        if answer_ts is None:
            answer_ts = self._bound_ts(msg.vad_start_ts or msg.ts)
        self._hits.append(
            _PendingHit(
                guest_id=guest_id,
                answer_ts=answer_ts,
                quality_bonus=quality_bonus,
                text=msg.text,
            )
        )
        if not self._arb_task or self._arb_task.done():
            self._arb_task = asyncio.create_task(self._resolve_after_window())

    async def _resolve_after_window(self) -> None:
        try:
            await asyncio.sleep(ARBITRATION_MS / 1000.0)
            if not self._hits or self._round_resolved.is_set():
                return
            best = min(self._hits, key=lambda h: h.answer_ts)
            elapsed_s = max(0.0, (best.answer_ts - self._round_start_ms) / 1000.0)
            speed_bonus = 50 if elapsed_s < 3.0 else (25 if elapsed_s < 6.0 else 0)
            if self.state.round_type == "intro_eclair" and self.state.clip_seconds == 1.0:
                speed_bonus = max(speed_bonus, 50)
            self._sync_scores()
            line = self.scores.get(best.guest_id)
            if line:
                streak_bonus = 25 * min(line.streak, 4)
                pts = 100 + best.quality_bonus + speed_bonus + streak_bonus
                if self.state.round_type == "duel":
                    pts *= 2
                line.score += pts
                line.streak += 1
                line.delta = pts
                for gid, other in self.scores.items():
                    if gid != best.guest_id:
                        other.delta = 0
            self.state.winner_id = best.guest_id
            g = self.party.guests.get(best.guest_id)
            if g:
                deezy_svc = self.party.services.get("deezy")
                if deezy_svc:
                    deezy_svc.award_xp(best.guest_id, 25)
                await self.party.bus.publish(
                    "dj.request", {"event": "blindtest_win", "name": g.name, "priority": 2}
                )
            self._round_resolved.set()
            await self._broadcast()
        except asyncio.CancelledError:
            return


def attach(party: Party) -> BlindtestService:
    svc = BlindtestService(party)
    party.services["blindtest"] = svc

    async def on_start(data: dict[str, Any]) -> None:
        rounds = int(data.get("rounds", 5))
        await svc.start(total_rounds=rounds)

    async def on_sim_answer(data: dict[str, Any]) -> None:
        gid = str(data.get("guest_id", ""))
        correct = bool(data.get("correct", True))
        delay = float(data.get("delay", 1.0))
        if gid:
            t = asyncio.create_task(svc._sim_reply(gid, correct, delay))
            svc._bg_tasks.add(t)
            t.add_done_callback(svc._bg_tasks.discard)

    async def on_bus_cmd(evt: dict[str, Any]) -> None:
        cmd = evt.get("cmd")
        if cmd == "blindtest.start":
            args = evt.get("args") or {}
            rounds = int(args.get("rounds", 5)) if isinstance(args, dict) else 5
            await svc.start(total_rounds=rounds)
        elif cmd == "blindtest.stop":
            await svc.stop()

    party.bus.subscribe("blindtest.start", on_start)
    party.bus.subscribe("intent.blindtest", on_start)
    party.bus.subscribe("console.command", on_bus_cmd)
    party.bus.subscribe("sim.answer", on_sim_answer)

    async def _buzz(client: Client | None, _t: str, data: P.Msg) -> None:
        assert isinstance(data, P.GameBuzz)
        if client and client.guest_id:
            await svc.handle_buzz(client.guest_id, data)

    async def _answer(client: Client | None, _t: str, data: P.Msg) -> None:
        assert isinstance(data, P.GameAnswer)
        if client and client.guest_id:
            await svc.handle_answer(client.guest_id, data)

    async def _vad(client: Client | None, _t: str, data: P.Msg) -> None:
        assert isinstance(data, P.VoiceVad)
        if client and client.guest_id:
            await svc.handle_vad(client.guest_id, data)

    party.on("game.buzz", _buzz)
    party.on("game.answer", _answer)
    party.on("voice.vad", _vad)

    def _snap(snap: P.StateSnapshot) -> None:
        snap.blindtest = svc.state if svc.state.phase != "idle" else None

    party.on_snapshot(_snap)
    return svc
