"""Protocole temps réel Deezy — source de vérité.

Enveloppe : ``{"v": 1, "type": "...", "ts": <ms serveur>, "data": {...}}``.
Les champs sont en camelCase sur le fil (alias Pydantic) pour coller au TypeScript.
Les types TS sont générés par ``make gen-protocol`` (voir ``protocol_export.py``).
"""

from __future__ import annotations

import json
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError
from pydantic.alias_generators import to_camel

PROTOCOL_VERSION = 1


class Msg(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="ignore")


# ---------------------------------------------------------------------------
# Types partagés
# ---------------------------------------------------------------------------
Role = Literal["stage", "guest", "console", "radio"]
Lang = Literal["fr", "pt"]
Mode = Literal["party", "blindtest", "statues"]
Ambiance = Literal["apero", "piste"]
GuestKind = Literal["real", "sim", "radio", "replay"]
Shape = Literal["bulle", "haricot", "goutte"]
# personnages 3D (GLB) proposés à l'onboarding ; à étendre quand un personnage est ajouté
Character = Literal["brume", "rouge", "jaune", "vert", "nuit"]
CHARACTERS: tuple[str, ...] = ("brume", "rouge", "jaune", "vert", "nuit")
DanceMove = Literal["bounce", "sway", "armsUp", "spin", "jump", "headbang", "sit"]
CurvePhase = Literal["echauffement", "montee", "pic", "redescente"]
# intention déclarée à l'arrivée (contexte de l'invité, un seul geste)
Intent = Literal["decompress", "letgo", "friends", "meet"]


class ArtistRef(Msg):
    id: int | None = None
    name: str
    picture: str | None = None


class TrackInfo(Msg):
    id: int
    title: str
    artist: str
    artist_id: int
    album: str = ""
    cover: str | None = None
    audio_url: str = Field(description="URL relative du proxy audio (même origine)")
    duration_ms: int = 30000
    bpm: float = 120.0
    energy: float = 0.5
    release_year: int | None = None
    first_beat: float = 0.0
    beat_period: float = 0.5
    beat_times: list[float] = Field(default_factory=list)
    sections: list[float] = Field(default_factory=list)
    chorus_at: float | None = None


class DeezyDNA(Msg):
    seed: int
    shape: Shape = "bulle"
    character: Character | None = None
    primary: str = "#A238FF"
    palette: list[str] = Field(default_factory=list)
    genres: list[str] = Field(
        default_factory=list, description="familles de genres → palette (tokens)"
    )
    roundness: float = 0.7
    height: float = 1.0
    bounce: float = 0.6
    moves: dict[str, float] = Field(default_factory=dict)
    eye: Literal["rond", "amande", "endormi"] = "rond"
    accessories: list[str] = Field(default_factory=list)
    level: int = 1
    xp: int = 0


class SensorState(Msg):
    motion: bool = False
    hr: bool = False
    mic: bool = False
    motion_source: Literal["device", "sim", "none"] = "none"
    hr_source: Literal["ble", "sim", "none"] = "none"


class GuestPublic(Msg):
    id: str
    name: str
    kind: GuestKind = "real"
    deezy_id: str | None = None
    deezy: DeezyDNA | None = None
    liked: list[ArtistRef] = Field(default_factory=list)
    hated: ArtistRef | None = None
    connected: bool = True
    onboarded: bool = False
    intent: Intent | None = None
    sensors: SensorState = Field(default_factory=SensorState)
    joined_at: int = 0


class GuestTick(Msg):
    u: float = 0.0
    energy: float = 0.0
    sync: float | None = None
    plv: float | None = None
    bpm: float | None = None
    dropped: bool = False
    engagement: float = 1.0


class CurvePoint(Msg):
    t: int
    target: float
    u: float | None = None
    phase: CurvePhase = "echauffement"


class AdapterInfo(Msg):
    name: str
    impl: str
    mock: bool
    ready: bool = True
    note: str = ""


class PartyInfo(Msg):
    code: str
    created_at: int
    lang: Lang = "fr"
    host_name: str | None = None
    title: str | None = Field(default=None, description="nom de la soirée, choisi sur la Scène")
    public_url: str | None = None
    flags: dict[str, bool] = Field(default_factory=dict)
    adapters: list[AdapterInfo] = Field(default_factory=list)
    demo_mode: bool = True
    night_id: str | None = Field(
        default=None, description="identifiant stable de la soirée dans l'historique"
    )


class PhotoPrompt(Msg):
    """Moment photo : chaque téléphone a jusqu'à ``deadline_ts`` pour prendre une photo."""

    id: str
    deadline_ts: int
    reason: Literal["peak", "console", "dj"] = "console"
    track_title: str | None = None
    artist: str | None = None
    unisson: int | None = None


class ScoreLine(Msg):
    guest_id: str
    name: str
    score: int = 0
    streak: int = 0
    delta: int = 0


class Reveal(Msg):
    title: str
    artist: str
    cover: str | None = None
    year: int | None = None
    answer: str | None = None
    owner_name: str | None = None


class BlindtestState(Msg):
    phase: Literal["intro", "listening", "answering", "reveal", "final", "idle"] = "idle"
    round: int = 0
    total_rounds: int = 5
    round_type: Literal["classique", "intro_eclair", "a_qui", "annee", "duel", "fredonne"] = (
        "classique"
    )
    round_label: str = ""
    question: str = ""
    clip_seconds: float | None = None
    deadline_ts: int | None = None
    scores: list[ScoreLine] = Field(default_factory=list)
    eligible: list[str] | None = None
    speaking: list[str] = Field(default_factory=list)
    winner_id: str | None = None
    reveal: Reveal | None = None
    last_wrong: str | None = None


class StatuesState(Msg):
    phase: Literal["dancing", "frozen", "result", "idle"] = "idle"
    round: int = 0
    alive: list[str] = Field(default_factory=list)
    out: list[str] = Field(default_factory=list)
    caught: list[str] = Field(default_factory=list)
    winner_id: str | None = None
    deadline_ts: int | None = None


class VetoState(Msg):
    votes: list[str] = Field(default_factory=list)
    needed: int = 2
    track_id: int | None = None


class DedicationInfo(Msg):
    id: str
    from_id: str
    from_name: str
    to: str
    message: str
    status: Literal["queued", "playing", "done"] = "queued"


class LogEntry(Msg):
    ts: int
    level: Literal["info", "warn", "error"] = "info"
    kind: str
    text: str


# ---------------------------------------------------------------------------
# Client → serveur
# ---------------------------------------------------------------------------
class Hello(Msg):
    role: Role
    guest_id: str | None = None
    name: str | None = None
    deezy_id: str | None = None
    lang: Lang | None = None
    client_version: str = "1"


class ClockPing(Msg):
    t0: float


class SensorMotion(Msg):
    hz: int = 20
    gravity: bool = False
    samples: list[tuple[float, float, float, float]] = Field(
        description="[tsServeurMs, x, y, z] en m/s²"
    )


class SensorHr(Msg):
    ts: float
    bpm: float
    rr: list[float] = Field(default_factory=list, description="intervalles RR en ms")
    source: Literal["ble", "sim"] = "ble"


class SensorStatus(Msg):
    sensors: SensorState


class VoiceVad(Msg):
    event: Literal["start", "end"]
    ts: float


class VoiceAudio(Msg):
    """Audio du bouton « parler au DJ » (appui maintenu), découpé en morceaux.

    Contrat : le téléphone envoie des morceaux ``seq`` = 0, 1, 2… d'un même ``utterance``
    (identifiant choisi par le téléphone), puis un dernier message ``final=True`` (``pcm``
    éventuellement vide). Le serveur transcrit (Gradium) et renvoie ``voice.transcript``.
    """

    utterance: str = Field(default="", max_length=64, description="identifiant de l'énoncé")
    purpose: Literal["command", "answer", "taste"] = "command"
    seq: int
    sample_rate: int = 24000
    pcm: str = Field(default="", description="PCM 16 bits LE mono, base64")
    final: bool = False
    ts: float | None = Field(default=None, description="début de parole, temps serveur (ms)")


class IntentText(Msg):
    text: str
    source: Literal["ptt", "wake", "text", "console"] = "text"
    ts: float | None = None


class TasteSubmit(Msg):
    liked: list[ArtistRef]
    hated: ArtistRef | None = None


class DeezyUpdate(Msg):
    name: str | None = None
    shape: Shape | None = None
    character: Character | None = None
    primary: str | None = None
    deezy_id: str | None = None
    intent: Intent | None = None


class GameBuzz(Msg):
    ts: float


class GameAnswer(Msg):
    text: str
    ts: float
    vad_start_ts: float | None = None


class VetoUse(Msg):
    pass


class ReactionEmoji(Msg):
    emoji: str


class DedicationSubmit(Msg):
    to: str
    message: str


class StageAudio(Msg):
    ts: float
    level: float
    speech_ratio: float
    chorus: float = 0.0


ConsoleCmd = Literal[
    "sim.add",
    "sim.remove",
    "sim.clear",
    "sim.params",
    "scenario.run",
    "scenario.stop",
    "flag.set",
    "mode.force",
    "ambiance.force",
    "track.force",
    "track.skip",
    "blindtest.start",
    "blindtest.stop",
    "statues.start",
    "statues.stop",
    "record.start",
    "record.stop",
    "session.replay",
    "lang.set",
    "replay.build",
    "dj.say",
    "guest.kick",
    "photo.prompt",
]


class ConsoleCommand(Msg):
    cmd: ConsoleCmd
    args: dict[str, Any] = Field(default_factory=dict)


# ---------------------------------------------------------------------------
# Serveur → clients
# ---------------------------------------------------------------------------
class HelloAck(Msg):
    client_id: str
    role: Role
    guest_id: str | None = None
    server_ts: int


class ClockPong(Msg):
    t0: float
    t1: float
    t2: float


class StateSnapshot(Msg):
    party: PartyInfo
    guests: list[GuestPublic]
    mode: Mode = "party"
    ambiance: Ambiance = "apero"
    track: TrackInfo | None = None
    track_start_ts: int | None = None
    next_track: TrackInfo | None = None
    queue_reason: str | None = None
    blindtest: BlindtestState | None = None
    statues: StatuesState | None = None
    veto: VetoState | None = None
    curve: list[CurvePoint] = Field(default_factory=list)
    log: list[LogEntry] = Field(default_factory=list)
    scenario: str | None = None
    recording: bool = False
    photo_prompt: PhotoPrompt | None = None


class StateTick(Msg):
    ts: int
    u: float
    m: float | None = None
    h: float | None = None
    v: float | None = None
    h_warming: bool = False
    per_guest: dict[str, GuestTick] = Field(default_factory=dict)
    mode: Mode = "party"
    ambiance: Ambiance = "apero"
    track_id: int | None = None
    position_ms: int | None = None
    target_energy: float = 0.5
    curve_phase: CurvePhase = "echauffement"
    volume: float = 1.0
    speech_ratio: float | None = None
    chorus: float | None = None
    flair: str | None = None


class PlayerLoad(Msg):
    track: TrackInfo
    start_at_server_ts: int
    fade_ms: int = 4000
    rate: float = 1.0
    offset_ms: int = 0
    reason: str | None = None


class PlayerPlay(Msg):
    track_id: int
    start_at_server_ts: int
    fade_ms: int = 4000
    rate: float = 1.0
    offset_ms: int = 0


class PlayerControl(Msg):
    action: Literal["pause", "resume", "stop", "volume", "clip"]
    at_server_ts: int
    value: float | None = None


class TtsInstruction(Msg):
    engine: Literal["browser", "gradium", "elevenlabs"] = "browser"
    lang: str = "fr-FR"
    rate: float = 1.08
    pitch: float = 1.05
    voice_hint: str | None = None


class DjSay(Msg):
    id: str
    text: str
    lang: Lang = "fr"
    event: str
    duration_ms: int
    priority: int = 1
    audio_url: str | None = None
    tts: TtsInstruction = Field(default_factory=TtsInstruction)


class DjCaption(Msg):
    id: str
    text: str
    until_ts: int


class ModeChange(Msg):
    mode: Mode
    ambiance: Ambiance
    reason: str = ""


class GameBlindtest(Msg):
    state: BlindtestState


class GameStatues(Msg):
    state: StatuesState


class GameVeto(Msg):
    state: VetoState


class GameDedication(Msg):
    dedication: DedicationInfo


class GuestJoined(Msg):
    guest: GuestPublic


class GuestUpdated(Msg):
    guest: GuestPublic


class GuestLeft(Msg):
    guest_id: str


class GuestSelf(Msg):
    guest_id: str
    jokers: int = 2
    score: int = 0
    prompt: str | None = None
    can_answer: bool = False


class DropoutAlert(Msg):
    guest_id: str
    name: str
    active: bool


class ReplayReady(Msg):
    replay_id: str


class Reaction(Msg):
    guest_id: str
    name: str
    emoji: str


class PhotoAdded(Msg):
    """Une photo vient d'entrer dans le Space de la soirée (affichée sur la Scène)."""

    card_id: str
    night_id: str
    guest_id: str | None = None
    name: str
    url: str
    late: bool = False
    track_title: str | None = None


class ConsoleLog(Msg):
    entries: list[LogEntry]


class FlagsUpdate(Msg):
    flags: dict[str, bool]


class LangChange(Msg):
    lang: Lang


class VoiceTranscript(Msg):
    """Résultat de la transcription d'un ``voice.audio`` (renvoyé au téléphone qui a parlé)."""

    utterance: str
    purpose: Literal["command", "answer", "taste"]
    text: str
    ok: bool = True
    engine: Literal["gradium", "none"] = "gradium"
    error: str | None = None


class ErrorMsg(Msg):
    code: str
    message: str


CLIENT_MESSAGES: dict[str, type[Msg]] = {
    "hello": Hello,
    "clock.ping": ClockPing,
    "sensor.motion": SensorMotion,
    "sensor.hr": SensorHr,
    "sensor.status": SensorStatus,
    "voice.vad": VoiceVad,
    "voice.audio": VoiceAudio,
    "intent.text": IntentText,
    "taste.submit": TasteSubmit,
    "deezy.update": DeezyUpdate,
    "game.buzz": GameBuzz,
    "game.answer": GameAnswer,
    "veto.use": VetoUse,
    "reaction.emoji": ReactionEmoji,
    "dedication.submit": DedicationSubmit,
    "stage.audio": StageAudio,
    "console.command": ConsoleCommand,
}

SERVER_MESSAGES: dict[str, type[Msg]] = {
    "hello.ack": HelloAck,
    "clock.pong": ClockPong,
    "state.snapshot": StateSnapshot,
    "state.tick": StateTick,
    "player.load": PlayerLoad,
    "player.play": PlayerPlay,
    "player.control": PlayerControl,
    "dj.say": DjSay,
    "dj.caption": DjCaption,
    "mode.change": ModeChange,
    "game.blindtest": GameBlindtest,
    "game.statues": GameStatues,
    "game.veto": GameVeto,
    "game.dedication": GameDedication,
    "guest.joined": GuestJoined,
    "guest.updated": GuestUpdated,
    "guest.left": GuestLeft,
    "guest.self": GuestSelf,
    "dropout.alert": DropoutAlert,
    "replay.ready": ReplayReady,
    "reaction": Reaction,
    "photo.prompt": PhotoPrompt,
    "photo.added": PhotoAdded,
    "console.log": ConsoleLog,
    "flags.update": FlagsUpdate,
    "lang.change": LangChange,
    "voice.transcript": VoiceTranscript,
    "error": ErrorMsg,
}


class ProtocolError(ValueError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


def parse_client(raw: str | bytes | dict[str, Any]) -> tuple[str, Msg]:
    """Valide une enveloppe client et renvoie (type, données typées)."""
    try:
        env = json.loads(raw) if isinstance(raw, (str, bytes)) else raw
    except json.JSONDecodeError as exc:
        raise ProtocolError("bad_json", str(exc)) from exc
    if not isinstance(env, dict):
        raise ProtocolError("bad_envelope", "l'enveloppe doit être un objet")
    if env.get("v") != PROTOCOL_VERSION:
        raise ProtocolError("bad_version", f"version attendue {PROTOCOL_VERSION}")
    mtype = env.get("type")
    model = CLIENT_MESSAGES.get(mtype) if isinstance(mtype, str) else None
    if model is None or not isinstance(mtype, str):
        raise ProtocolError("unknown_type", f"type inconnu : {mtype!r}")
    try:
        data = model.model_validate(env.get("data") or {})
    except ValidationError as exc:
        raise ProtocolError("bad_data", exc.errors()[0].get("msg", "données invalides")) from exc
    return mtype, data


def envelope(mtype: str, data: Msg | dict[str, Any], ts: int) -> dict[str, Any]:
    """Construit une enveloppe serveur (validée si le type est connu)."""
    model = SERVER_MESSAGES.get(mtype) or CLIENT_MESSAGES.get(mtype)
    if isinstance(data, Msg):
        payload = data.model_dump(by_alias=True, mode="json")
    elif model is not None:
        payload = model.model_validate(data).model_dump(by_alias=True, mode="json")
    else:
        payload = data
    return {"v": PROTOCOL_VERSION, "type": mtype, "ts": ts, "data": payload}


def client_envelope(mtype: str, data: Msg, ts: float) -> dict[str, Any]:
    """Enveloppe côté client (utilisée par le simulateur et les tests)."""
    return {
        "v": PROTOCOL_VERSION,
        "type": mtype,
        "ts": int(ts),
        "data": data.model_dump(by_alias=True, mode="json"),
    }
