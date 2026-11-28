"use client";

/** Persistance locale de l'invité : identifiant par soirée, et son Deezy (entre soirées). */

export interface StoredProfile {
  deezyId: string | null;
  name: string;
  shape?: "bulle" | "haricot" | "goutte";
  primary?: string;
  character?: "brume" | "rouge" | "jaune" | "vert" | "nuit";
}

const PROFILE_KEY = "deezy.profile";
const guestKey = (code: string) => `deezy.guest.${code}`;

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export const guestStorage = {
  guestId: (code: string): string | null => safe(() => localStorage.getItem(guestKey(code)), null),
  setGuestId: (code: string, id: string) =>
    safe(() => localStorage.setItem(guestKey(code), id), undefined),
  profile: (): StoredProfile | null =>
    safe(() => {
      const raw = localStorage.getItem(PROFILE_KEY);
      return raw ? (JSON.parse(raw) as StoredProfile) : null;
    }, null),
  setProfile: (p: StoredProfile) =>
    safe(() => localStorage.setItem(PROFILE_KEY, JSON.stringify(p)), undefined),
};
