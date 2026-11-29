/* eslint-disable */
// ⚠️ Fichier généré par packages/protocol/gen.mjs — ne pas modifier à la main.
// Source de vérité : apps/api/deezy_api/protocol.py
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "AdapterInfo".
 */
export interface AdapterInfo {
  name: string;
  impl: string;
  mock: boolean;
  ready?: boolean;
  note?: string;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "ArtistRef".
 */
export interface ArtistRef {
  id?: number | null;
  name: string;
  picture?: string | null;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "BlindtestState".
 */
export interface BlindtestState {
  phase?: "intro" | "listening" | "answering" | "reveal" | "final" | "idle";
  round?: number;
  totalRounds?: number;
  roundType?: "classique" | "intro_eclair" | "a_qui" | "annee" | "duel" | "fredonne";
  roundLabel?: string;
  question?: string;
  clipSeconds?: number | null;
  deadlineTs?: number | null;
  scores?: ScoreLine[];
  eligible?: string[] | null;
  speaking?: string[];
  winnerId?: string | null;
  reveal?: Reveal | null;
  lastWrong?: string | null;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "ScoreLine".
 */
export interface ScoreLine {
  guestId: string;
  name: string;
  score?: number;
  streak?: number;
  delta?: number;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "Reveal".
 */
export interface Reveal {
  title: string;
  artist: string;
  cover?: string | null;
  year?: number | null;
  answer?: string | null;
  ownerName?: string | null;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "ClockPing".
 */
export interface ClockPing {
  t0: number;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "ClockPong".
 */
export interface ClockPong {
  t0: number;
  t1: number;
  t2: number;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "ConsoleCommand".
 */
export interface ConsoleCommand {
  cmd:
    | "sim.add"
    | "sim.remove"
    | "sim.clear"
    | "sim.params"
    | "scenario.run"
    | "scenario.stop"
    | "flag.set"
    | "mode.force"
    | "ambiance.force"
    | "track.force"
    | "track.skip"
    | "blindtest.start"
    | "blindtest.stop"
    | "statues.start"
    | "statues.stop"
    | "record.start"
    | "record.stop"
    | "session.replay"
    | "lang.set"
    | "replay.build"
    | "dj.say"
    | "guest.kick"
    | "photo.prompt";
  args?: {
    [k: string]: unknown;
  };
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "ConsoleLog".
 */
export interface ConsoleLog {
  entries: LogEntry[];
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "LogEntry".
 */
export interface LogEntry {
  ts: number;
  level?: "info" | "warn" | "error";
  kind: string;
  text: string;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "CurvePoint".
 */
export interface CurvePoint {
  t: number;
  target: number;
  u?: number | null;
  phase?: "echauffement" | "montee" | "pic" | "redescente";
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "DedicationInfo".
 */
export interface DedicationInfo {
  id: string;
  fromId: string;
  fromName: string;
  to: string;
  message: string;
  status?: "queued" | "playing" | "done";
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "DedicationSubmit".
 */
export interface DedicationSubmit {
  to: string;
  message: string;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "DeezyDNA".
 */
export interface DeezyDNA {
  seed: number;
  shape?: "bulle" | "haricot" | "goutte";
  character?: ("brume" | "rouge" | "jaune" | "vert" | "nuit") | null;
  primary?: string;
  palette?: string[];
  /**
   * familles de genres → palette (tokens)
   */
  genres?: string[];
  roundness?: number;
  height?: number;
  bounce?: number;
  moves?: {
    [k: string]: number;
  };
  eye?: "rond" | "amande" | "endormi";
  accessories?: string[];
  level?: number;
  xp?: number;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "DeezyUpdate".
 */
export interface DeezyUpdate {
  name?: string | null;
  shape?: ("bulle" | "haricot" | "goutte") | null;
  character?: ("brume" | "rouge" | "jaune" | "vert" | "nuit") | null;
  primary?: string | null;
  deezyId?: string | null;
  intent?: ("decompress" | "letgo" | "friends" | "meet") | null;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "DjCaption".
 */
export interface DjCaption {
  id: string;
  text: string;
  untilTs: number;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "DjSay".
 */
export interface DjSay {
  id: string;
  text: string;
  lang?: "fr" | "pt";
  event: string;
  durationMs: number;
  priority?: number;
  audioUrl?: string | null;
  tts?: TtsInstruction;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "TtsInstruction".
 */
export interface TtsInstruction {
  engine?: "browser" | "gradium" | "elevenlabs";
  lang?: string;
  rate?: number;
  pitch?: number;
  voiceHint?: string | null;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "DropoutAlert".
 */
export interface DropoutAlert {
  guestId: string;
  name: string;
  active: boolean;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "ErrorMsg".
 */
export interface ErrorMsg {
  code: string;
  message: string;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "FlagsUpdate".
 */
export interface FlagsUpdate {
  flags: {
    [k: string]: boolean;
  };
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "GameAnswer".
 */
export interface GameAnswer {
  text: string;
  ts: number;
  vadStartTs?: number | null;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "GameBlindtest".
 */
export interface GameBlindtest {
  state: BlindtestState;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "GameBuzz".
 */
export interface GameBuzz {
  ts: number;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "GameDedication".
 */
export interface GameDedication {
  dedication: DedicationInfo;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "GameStatues".
 */
export interface GameStatues {
  state: StatuesState;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "StatuesState".
 */
export interface StatuesState {
  phase?: "dancing" | "frozen" | "result" | "idle";
  round?: number;
  alive?: string[];
  out?: string[];
  caught?: string[];
  winnerId?: string | null;
  deadlineTs?: number | null;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "GameVeto".
 */
export interface GameVeto {
  state: VetoState;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "VetoState".
 */
export interface VetoState {
  votes?: string[];
  needed?: number;
  trackId?: number | null;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "GuestJoined".
 */
export interface GuestJoined {
  guest: GuestPublic;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "GuestPublic".
 */
export interface GuestPublic {
  id: string;
  name: string;
  kind?: "real" | "sim" | "radio" | "replay";
  deezyId?: string | null;
  deezy?: DeezyDNA | null;
  liked?: ArtistRef[];
  hated?: ArtistRef | null;
  connected?: boolean;
  onboarded?: boolean;
  intent?: ("decompress" | "letgo" | "friends" | "meet") | null;
  sensors?: SensorState;
  joinedAt?: number;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "SensorState".
 */
export interface SensorState {
  motion?: boolean;
  hr?: boolean;
  mic?: boolean;
  motionSource?: "device" | "sim" | "none";
  hrSource?: "ble" | "sim" | "none";
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "GuestLeft".
 */
export interface GuestLeft {
  guestId: string;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "GuestSelf".
 */
export interface GuestSelf {
  guestId: string;
  jokers?: number;
  score?: number;
  prompt?: string | null;
  canAnswer?: boolean;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "GuestTick".
 */
export interface GuestTick {
  u?: number;
  energy?: number;
  sync?: number | null;
  plv?: number | null;
  bpm?: number | null;
  dropped?: boolean;
  engagement?: number;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "GuestUpdated".
 */
export interface GuestUpdated {
  guest: GuestPublic;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "Hello".
 */
export interface Hello {
  role: "stage" | "guest" | "console" | "radio";
  guestId?: string | null;
  name?: string | null;
  deezyId?: string | null;
  lang?: ("fr" | "pt") | null;
  clientVersion?: string;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "HelloAck".
 */
export interface HelloAck {
  clientId: string;
  role: "stage" | "guest" | "console" | "radio";
  guestId?: string | null;
  serverTs: number;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "IntentText".
 */
export interface IntentText {
  text: string;
  source?: "ptt" | "wake" | "text" | "console";
  ts?: number | null;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "LangChange".
 */
export interface LangChange {
  lang: "fr" | "pt";
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "ModeChange".
 */
export interface ModeChange {
  mode: "party" | "blindtest" | "statues";
  ambiance: "apero" | "piste";
  reason?: string;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "PartyInfo".
 */
export interface PartyInfo {
  code: string;
  createdAt: number;
  lang?: "fr" | "pt";
  hostName?: string | null;
  /**
   * nom de la soirée, choisi sur la Scène
   */
  title?: string | null;
  publicUrl?: string | null;
  flags?: {
    [k: string]: boolean;
  };
  adapters?: AdapterInfo[];
  demoMode?: boolean;
  /**
   * identifiant stable de la soirée dans l'historique
   */
  nightId?: string | null;
}
/**
 * Une photo vient d'entrer dans le Space de la soirée (affichée sur la Scène).
 *
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "PhotoAdded".
 */
export interface PhotoAdded {
  cardId: string;
  nightId: string;
  guestId?: string | null;
  name: string;
  url: string;
  late?: boolean;
  trackTitle?: string | null;
}
/**
 * Moment photo : chaque téléphone a jusqu'à ``deadline_ts`` pour prendre une photo.
 *
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "PhotoPrompt".
 */
export interface PhotoPrompt {
  id: string;
  deadlineTs: number;
  reason?: "peak" | "console" | "dj";
  trackTitle?: string | null;
  artist?: string | null;
  unisson?: number | null;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "PlayerControl".
 */
export interface PlayerControl {
  action: "pause" | "resume" | "stop" | "volume" | "clip";
  atServerTs: number;
  value?: number | null;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "PlayerLoad".
 */
export interface PlayerLoad {
  track: TrackInfo;
  startAtServerTs: number;
  fadeMs?: number;
  rate?: number;
  offsetMs?: number;
  reason?: string | null;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "TrackInfo".
 */
export interface TrackInfo {
  id: number;
  title: string;
  artist: string;
  artistId: number;
  album?: string;
  cover?: string | null;
  /**
   * URL relative du proxy audio (même origine)
   */
  audioUrl: string;
  durationMs?: number;
  bpm?: number;
  energy?: number;
  releaseYear?: number | null;
  firstBeat?: number;
  beatPeriod?: number;
  beatTimes?: number[];
  sections?: number[];
  chorusAt?: number | null;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "PlayerPlay".
 */
export interface PlayerPlay {
  trackId: number;
  startAtServerTs: number;
  fadeMs?: number;
  rate?: number;
  offsetMs?: number;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "Reaction".
 */
export interface Reaction {
  guestId: string;
  name: string;
  emoji: string;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "ReactionEmoji".
 */
export interface ReactionEmoji {
  emoji: string;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "ReplayReady".
 */
export interface ReplayReady {
  replayId: string;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "SensorHr".
 */
export interface SensorHr {
  ts: number;
  bpm: number;
  /**
   * intervalles RR en ms
   */
  rr?: number[];
  source?: "ble" | "sim";
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "SensorMotion".
 */
export interface SensorMotion {
  hz?: number;
  gravity?: boolean;
  /**
   * [tsServeurMs, x, y, z] en m/s²
   */
  samples: [unknown, unknown, unknown, unknown][];
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "SensorStatus".
 */
export interface SensorStatus {
  sensors: SensorState;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "StageAudio".
 */
export interface StageAudio {
  ts: number;
  level: number;
  speechRatio: number;
  chorus?: number;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "StateSnapshot".
 */
export interface StateSnapshot {
  party: PartyInfo;
  guests: GuestPublic[];
  mode?: "party" | "blindtest" | "statues";
  ambiance?: "apero" | "piste";
  track?: TrackInfo | null;
  trackStartTs?: number | null;
  nextTrack?: TrackInfo | null;
  queueReason?: string | null;
  blindtest?: BlindtestState | null;
  statues?: StatuesState | null;
  veto?: VetoState | null;
  curve?: CurvePoint[];
  log?: LogEntry[];
  scenario?: string | null;
  recording?: boolean;
  photoPrompt?: PhotoPrompt | null;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "StateTick".
 */
export interface StateTick {
  ts: number;
  u: number;
  m?: number | null;
  h?: number | null;
  v?: number | null;
  hWarming?: boolean;
  perGuest?: {
    [k: string]: GuestTick;
  };
  mode?: "party" | "blindtest" | "statues";
  ambiance?: "apero" | "piste";
  trackId?: number | null;
  positionMs?: number | null;
  targetEnergy?: number;
  curvePhase?: "echauffement" | "montee" | "pic" | "redescente";
  volume?: number;
  speechRatio?: number | null;
  chorus?: number | null;
  flair?: string | null;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "TasteSubmit".
 */
export interface TasteSubmit {
  liked: ArtistRef[];
  hated?: ArtistRef | null;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "VetoUse".
 */
export interface VetoUse {}
/**
 * Audio du bouton « parler au DJ » (appui maintenu), découpé en morceaux.
 *
 * Contrat : le téléphone envoie des morceaux ``seq`` = 0, 1, 2… d'un même ``utterance``
 * (identifiant choisi par le téléphone), puis un dernier message ``final=True`` (``pcm``
 * éventuellement vide). Le serveur transcrit (Gradium) et renvoie ``voice.transcript``.
 *
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "VoiceAudio".
 */
export interface VoiceAudio {
  /**
   * identifiant de l'énoncé
   */
  utterance?: string;
  purpose?: "command" | "answer" | "taste";
  seq: number;
  sampleRate?: number;
  /**
   * PCM 16 bits LE mono, base64
   */
  pcm?: string;
  final?: boolean;
  /**
   * début de parole, temps serveur (ms)
   */
  ts?: number | null;
}
/**
 * Résultat de la transcription d'un ``voice.audio`` (renvoyé au téléphone qui a parlé).
 *
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "VoiceTranscript".
 */
export interface VoiceTranscript {
  utterance: string;
  purpose: "command" | "answer" | "taste";
  text: string;
  ok?: boolean;
  engine?: "gradium" | "none";
  error?: string | null;
}
/**
 * This interface was referenced by `ProtocolRoot`'s JSON-Schema
 * via the `definition` "VoiceVad".
 */
export interface VoiceVad {
  event: "start" | "end";
  ts: number;
}

export const PROTOCOL_VERSION = 1 as const;

export interface ClientMessages {
  "hello": Hello;
  "clock.ping": ClockPing;
  "sensor.motion": SensorMotion;
  "sensor.hr": SensorHr;
  "sensor.status": SensorStatus;
  "voice.vad": VoiceVad;
  "voice.audio": VoiceAudio;
  "intent.text": IntentText;
  "taste.submit": TasteSubmit;
  "deezy.update": DeezyUpdate;
  "game.buzz": GameBuzz;
  "game.answer": GameAnswer;
  "veto.use": VetoUse;
  "reaction.emoji": ReactionEmoji;
  "dedication.submit": DedicationSubmit;
  "stage.audio": StageAudio;
  "console.command": ConsoleCommand;
}

export interface ServerMessages {
  "hello.ack": HelloAck;
  "clock.pong": ClockPong;
  "state.snapshot": StateSnapshot;
  "state.tick": StateTick;
  "player.load": PlayerLoad;
  "player.play": PlayerPlay;
  "player.control": PlayerControl;
  "dj.say": DjSay;
  "dj.caption": DjCaption;
  "mode.change": ModeChange;
  "game.blindtest": GameBlindtest;
  "game.statues": GameStatues;
  "game.veto": GameVeto;
  "game.dedication": GameDedication;
  "guest.joined": GuestJoined;
  "guest.updated": GuestUpdated;
  "guest.left": GuestLeft;
  "guest.self": GuestSelf;
  "dropout.alert": DropoutAlert;
  "replay.ready": ReplayReady;
  "reaction": Reaction;
  "photo.prompt": PhotoPrompt;
  "photo.added": PhotoAdded;
  "console.log": ConsoleLog;
  "flags.update": FlagsUpdate;
  "lang.change": LangChange;
  "voice.transcript": VoiceTranscript;
  "error": ErrorMsg;
}

export type ClientType = keyof ClientMessages;
export type ServerType = keyof ServerMessages;

export const CLIENT_TYPES = ["hello","clock.ping","sensor.motion","sensor.hr","sensor.status","voice.vad","voice.audio","intent.text","taste.submit","deezy.update","game.buzz","game.answer","veto.use","reaction.emoji","dedication.submit","stage.audio","console.command"] as const;
export const SERVER_TYPES = ["hello.ack","clock.pong","state.snapshot","state.tick","player.load","player.play","player.control","dj.say","dj.caption","mode.change","game.blindtest","game.statues","game.veto","game.dedication","guest.joined","guest.updated","guest.left","guest.self","dropout.alert","replay.ready","reaction","photo.prompt","photo.added","console.log","flags.update","lang.change","voice.transcript","error"] as const;

export const REQUIRED_KEYS: Record<string, readonly string[]> = {
  "hello": [
    "role"
  ],
  "clock.ping": [
    "t0"
  ],
  "sensor.motion": [
    "samples"
  ],
  "sensor.hr": [
    "ts",
    "bpm"
  ],
  "sensor.status": [
    "sensors"
  ],
  "voice.vad": [
    "event",
    "ts"
  ],
  "voice.audio": [
    "seq"
  ],
  "intent.text": [
    "text"
  ],
  "taste.submit": [
    "liked"
  ],
  "deezy.update": [],
  "game.buzz": [
    "ts"
  ],
  "game.answer": [
    "text",
    "ts"
  ],
  "veto.use": [],
  "reaction.emoji": [
    "emoji"
  ],
  "dedication.submit": [
    "to",
    "message"
  ],
  "stage.audio": [
    "ts",
    "level",
    "speechRatio"
  ],
  "console.command": [
    "cmd"
  ],
  "hello.ack": [
    "clientId",
    "role",
    "serverTs"
  ],
  "clock.pong": [
    "t0",
    "t1",
    "t2"
  ],
  "state.snapshot": [
    "party",
    "guests"
  ],
  "state.tick": [
    "ts",
    "u"
  ],
  "player.load": [
    "track",
    "startAtServerTs"
  ],
  "player.play": [
    "trackId",
    "startAtServerTs"
  ],
  "player.control": [
    "action",
    "atServerTs"
  ],
  "dj.say": [
    "id",
    "text",
    "event",
    "durationMs"
  ],
  "dj.caption": [
    "id",
    "text",
    "untilTs"
  ],
  "mode.change": [
    "mode",
    "ambiance"
  ],
  "game.blindtest": [
    "state"
  ],
  "game.statues": [
    "state"
  ],
  "game.veto": [
    "state"
  ],
  "game.dedication": [
    "dedication"
  ],
  "guest.joined": [
    "guest"
  ],
  "guest.updated": [
    "guest"
  ],
  "guest.left": [
    "guestId"
  ],
  "guest.self": [
    "guestId"
  ],
  "dropout.alert": [
    "guestId",
    "name",
    "active"
  ],
  "replay.ready": [
    "replayId"
  ],
  "reaction": [
    "guestId",
    "name",
    "emoji"
  ],
  "photo.prompt": [
    "id",
    "deadlineTs"
  ],
  "photo.added": [
    "cardId",
    "nightId",
    "name",
    "url"
  ],
  "console.log": [
    "entries"
  ],
  "flags.update": [
    "flags"
  ],
  "lang.change": [
    "lang"
  ],
  "voice.transcript": [
    "utterance",
    "purpose",
    "text"
  ],
  "error": [
    "code",
    "message"
  ]
};

export interface Envelope<T extends string = string, D = unknown> {
  v: typeof PROTOCOL_VERSION;
  type: T;
  ts: number;
  data: D;
}

export type ServerEnvelope = {
  [K in ServerType]: Envelope<K, ServerMessages[K]>;
}[ServerType];
