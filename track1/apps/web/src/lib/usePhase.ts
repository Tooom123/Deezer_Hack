"use client";

import { useCallback } from "react";
import { usePartyStore } from "@/store/party";
import { beatAt, type BeatGrid } from "./beatclock";

/** Grille de temps du titre en cours (ou 120 BPM par défaut tant que rien ne joue). */
export function currentGrid(): BeatGrid {
  const s = usePartyStore.getState();
  if (s.track && s.trackStartTs) {
    return {
      startTs: s.trackStartTs,
      firstBeat: s.track.firstBeat ?? 0,
      beatPeriod: s.track.beatPeriod ?? 0.5,
    };
  }
  return { startTs: 0, firstBeat: 0, beatPeriod: 0.5 };
}

export function serverNow(): number {
  const conn = usePartyStore.getState().conn;
  return conn ? conn.clock.now() : Date.now();
}

/** Renvoie une fonction stable qui donne la phase courante (0..1) du temps musical. */
export function usePhase(): () => number {
  return useCallback(() => beatAt(currentGrid(), serverNow()).phase, []);
}

export function beatNow() {
  return beatAt(currentGrid(), serverNow());
}
