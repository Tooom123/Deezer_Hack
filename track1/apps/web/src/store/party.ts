"use client";

import { create } from "zustand";
import type {
  BlindtestState,
  CurvePoint,
  DedicationInfo,
  DjSay,
  GuestPublic,
  LogEntry,
  PartyInfo,
  PhotoPrompt,
  StateSnapshot,
  StateTick,
  StatuesState,
  TrackInfo,
  VetoState,
} from "@/protocol/messages";
import type { ConnStatus, DeezyConnection } from "@/lib/ws";

export interface Caption {
  id: string;
  text: string;
  untilTs: number;
  event?: string;
}

export interface FloatingReaction {
  id: number;
  guestId: string;
  name: string;
  emoji: string;
  at: number;
}

export interface PlayerCue {
  track: TrackInfo;
  startAtServerTs: number;
  fadeMs: number;
  rate: number;
  offsetMs: number;
  reason?: string | null;
}

export interface PartyState {
  conn: DeezyConnection | null;
  status: ConnStatus;
  clientId: string | null;
  guestId: string | null;
  party: PartyInfo | null;
  guests: Record<string, GuestPublic>;
  mode: StateSnapshot["mode"];
  ambiance: StateSnapshot["ambiance"];
  track: TrackInfo | null;
  trackStartTs: number | null;
  nextTrack: TrackInfo | null;
  queueReason: string | null;
  cue: PlayerCue | null;
  blindtest: BlindtestState | null;
  statues: StatuesState | null;
  veto: VetoState | null;
  curve: CurvePoint[];
  log: LogEntry[];
  scenario: string | null;
  recording: boolean;
  tick: StateTick | null;
  history: { ts: number; u: number }[];
  caption: Caption | null;
  lastSay: DjSay | null;
  reactions: FloatingReaction[];
  dedication: DedicationInfo | null;
  self: { jokers: number; score: number; prompt: string | null; canAnswer: boolean } | null;
  lastReplayId: string | null;
  /** moment photo en cours (connu aussi d'un écran ouvert après son lancement) */
  photoPrompt: PhotoPrompt | null;
}

const initial: Omit<PartyState, "conn"> = {
  status: "connecting",
  clientId: null,
  guestId: null,
  party: null,
  guests: {},
  mode: "party",
  ambiance: "apero",
  track: null,
  trackStartTs: null,
  nextTrack: null,
  queueReason: null,
  cue: null,
  blindtest: null,
  statues: null,
  veto: null,
  curve: [],
  log: [],
  scenario: null,
  recording: false,
  tick: null,
  history: [],
  caption: null,
  lastSay: null,
  reactions: [],
  dedication: null,
  self: null,
  lastReplayId: null,
  photoPrompt: null,
};

export const usePartyStore = create<PartyState>(() => ({ conn: null, ...initial }));

const HISTORY_MAX = 4 * 60 * 3; // 3 minutes à 4 Hz
let reactionSeq = 0;

/** Relie une connexion au store (tous les messages serveur). Renvoie la fonction de nettoyage. */
export function bindConnection(conn: DeezyConnection): () => void {
  const set = usePartyStore.setState;
  const get = usePartyStore.getState;
  set({ conn, ...initial });
  const offs = [
    conn.on("hello.ack", (d) => set({ clientId: d.clientId, guestId: d.guestId ?? null })),
    conn.on("state.snapshot", (d) => {
      const prevCue = get().cue;
      let nextCue = prevCue;
      if (d.nextTrack && prevCue && prevCue.track.id === d.nextTrack.id) {
        nextCue = { ...prevCue, track: d.nextTrack };
      } else if (d.track && d.trackStartTs) {
        nextCue =
          prevCue && prevCue.track.id === d.track.id
            ? { ...prevCue, track: d.track }
            : { track: d.track, startAtServerTs: d.trackStartTs, fadeMs: 0, rate: 1, offsetMs: 0 };
      }
      set({
        party: d.party,
        guests: Object.fromEntries(d.guests.map((g) => [g.id, g])),
        mode: d.mode ?? "party",
        ambiance: d.ambiance ?? "apero",
        track: d.track ?? null,
        trackStartTs: d.trackStartTs ?? null,
        nextTrack: d.nextTrack ?? null,
        queueReason: d.queueReason ?? null,
        blindtest: d.blindtest ?? null,
        statues: d.statues ?? null,
        veto: d.veto ?? null,
        curve: d.curve ?? [],
        log: d.log ?? [],
        scenario: d.scenario ?? null,
        recording: d.recording ?? false,
        cue: nextCue,
        photoPrompt: d.photoPrompt ?? null,
      });
    }),
    conn.on("state.tick", (d) => {
      const h = get().history;
      const next = h.length >= HISTORY_MAX ? h.slice(h.length - HISTORY_MAX + 1) : h.slice();
      next.push({ ts: d.ts, u: d.u });
      set({
        tick: d,
        history: next,
        mode: d.mode ?? get().mode,
        ambiance: d.ambiance ?? get().ambiance,
      });
    }),
    conn.on("guest.joined", (d) => set({ guests: { ...get().guests, [d.guest.id]: d.guest } })),
    conn.on("guest.updated", (d) => set({ guests: { ...get().guests, [d.guest.id]: d.guest } })),
    conn.on("guest.left", (d) => {
      const g = { ...get().guests };
      delete g[d.guestId];
      set({ guests: g });
    }),
    conn.on("guest.self", (d) =>
      set({
        self: {
          jokers: d.jokers ?? 2,
          score: d.score ?? 0,
          prompt: d.prompt ?? null,
          canAnswer: d.canAnswer ?? false,
        },
      }),
    ),
    conn.on("player.load", (d) =>
      set({
        cue: {
          track: d.track,
          startAtServerTs: d.startAtServerTs,
          fadeMs: d.fadeMs ?? 4000,
          rate: d.rate ?? 1,
          offsetMs: d.offsetMs ?? 0,
          reason: d.reason,
        },
        nextTrack: d.track,
        queueReason: d.reason ?? null,
      }),
    ),
    conn.on("player.play", (d) => {
      const cue = get().cue;
      if (cue && cue.track.id === d.trackId) {
        set({
          track: cue.track,
          trackStartTs: d.startAtServerTs,
          nextTrack: null,
        });
      }
    }),
    conn.on("dj.say", (d) => set({ lastSay: d })),
    conn.on("dj.caption", (d) => set({ caption: { id: d.id, text: d.text, untilTs: d.untilTs } })),
    conn.on("mode.change", (d) => set({ mode: d.mode, ambiance: d.ambiance })),
    conn.on("game.blindtest", (d) => set({ blindtest: d.state })),
    conn.on("game.statues", (d) => set({ statues: d.state })),
    conn.on("game.veto", (d) => set({ veto: d.state })),
    conn.on("game.dedication", (d) => set({ dedication: d.dedication })),
    conn.on("console.log", (d) => set({ log: [...get().log, ...d.entries].slice(-300) })),
    conn.on("flags.update", (d) => {
      const p = get().party;
      if (p) set({ party: { ...p, flags: d.flags } });
    }),
    conn.on("lang.change", (d) => {
      const p = get().party;
      if (p) set({ party: { ...p, lang: d.lang } });
    }),
    conn.on("reaction", (d) => {
      const r: FloatingReaction = { id: ++reactionSeq, ...d, at: Date.now() };
      set({ reactions: [...get().reactions.filter((x) => Date.now() - x.at < 4000), r] });
    }),
    conn.on("replay.ready", (d) => set({ lastReplayId: d.replayId })),
    conn.on("photo.prompt", (d) => set({ photoPrompt: d })),
  ];
  return () => offs.forEach((off) => off());
}
