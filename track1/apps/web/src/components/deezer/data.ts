"use client";

import { useEffect, useState } from "react";
import { brand, purple, tertiary } from "@/design/tokens";

/**
 * Données de la maquette « app Deezer » : groupes Shaker, compte local, titres réels du catalogue.
 * Pas d'API Shaker publique : le groupe est simulé, les titres viennent du catalogue Deezer (cache).
 */

export type Platform = "Deezer" | "Spotify" | "Apple Music" | "YouTube Music";

export interface ShakerMember {
  name: string;
  platform: Platform;
  color: string;
  topArtist: string;
}

export interface ShakerGroup {
  id: string;
  name: string;
  host: string;
  compat: number;
  members: ShakerMember[];
  funFacts: { title: string; value: string; detail: string }[];
}

export const PLATFORM_COLOR: Record<Platform, string> = {
  Deezer: brand.purple,
  Spotify: "#1ED760",
  "Apple Music": "#FA2D48",
  "YouTube Music": "#FF0033",
};

export const GROUPS: ShakerGroup[] = [
  {
    id: "anniv-lea",
    name: "Anniv de Léa",
    host: "Léa",
    compat: 78,
    members: [
      { name: "Léa", platform: "Deezer", color: brand.purple, topArtist: "Angèle" },
      { name: "Tom", platform: "Spotify", color: brand.acid, topArtist: "Ninho" },
      { name: "Inès", platform: "Apple Music", color: tertiary.pink, topArtist: "Aya Nakamura" },
      { name: "Yanis", platform: "YouTube Music", color: brand.teal, topArtist: "SDM" },
      { name: "Camila", platform: "Spotify", color: brand.orange, topArtist: "Anitta" },
      { name: "Thiago", platform: "Deezer", color: tertiary.blue, topArtist: "GIMS" },
    ],
    funFacts: [
      { title: "Le duo parfait", value: "Tom × Yanis", detail: "91 % de compatibilité, le rap FR les réunit" },
      { title: "Plaisir coupable", value: "Inès", detail: "écoute « Macarena » en boucle le dimanche" },
      { title: "Le plus pointu", value: "Camila", detail: "62 % de ses artistes sont inconnus du groupe" },
    ],
  },
  {
    id: "coloc",
    name: "Coloc Belleville",
    host: "Léa",
    compat: 64,
    members: [
      { name: "Léa", platform: "Deezer", color: brand.purple, topArtist: "Angèle" },
      { name: "Sofiane", platform: "Spotify", color: purple[200], topArtist: "Jul" },
      { name: "Manon", platform: "Deezer", color: tertiary.blue, topArtist: "Clara Luciani" },
      { name: "Hugo", platform: "Apple Music", color: brand.teal, topArtist: "Niska" },
    ],
    funFacts: [],
  },
  {
    id: "lisbonne",
    name: "Week-end Lisbonne",
    host: "Thiago",
    compat: 71,
    members: [
      { name: "Thiago", platform: "Deezer", color: tertiary.blue, topArtist: "GIMS" },
      { name: "Léa", platform: "Deezer", color: brand.purple, topArtist: "Angèle" },
      { name: "Camila", platform: "Spotify", color: brand.orange, topArtist: "Anitta" },
    ],
    funFacts: [],
  },
];

export const groupById = (id: string) => GROUPS.find((g) => g.id === id) ?? GROUPS[0]!;

/** Bilan de soirée renvoyé par /api/replays/{code} (champs utilisés ici). */
export interface NightReplay {
  id: string;
  code: string;
  guestCount: number;
  peakUnisson: number;
  guests: { id: string; name: string; primary: string }[];
  playlist: {
    id: number;
    title: string;
    artist: string;
    cover?: string | null;
    coverProxy?: string | null;
    avgUnisson: number;
    deezerUrl: string;
  }[];
  topMoments: { title: string; artist: string; peakUnisson: number; cover?: string | null }[];
  mostSung?: { title: string; artist: string } | null;
  bestRhythm?: { name: string; sync: number } | null;
  blindtestWinner?: { name: string; score: number } | null;
  deezerPlaylist?: { id: string; url: string; added: number } | null;
}

export async function fetchNight(code: string): Promise<NightReplay | null> {
  try {
    const r = await fetch(`/api/replays/${encodeURIComponent(code)}`);
    return r.ok ? ((await r.json()) as NightReplay) : null;
  } catch {
    return null;
  }
}

export function nightFromReplay(
  data: NightReplay,
  meta: { code: string; nightId: string | null; host: string; groupName: string },
): SavedNight {
  return {
    code: meta.code,
    nightId: meta.nightId,
    host: meta.host,
    title: `Notre soirée · ${meta.groupName}`,
    savedAt: Date.now(),
    covers: data.playlist.slice(0, 4).map((t) => t.cover ?? null).filter((c): c is string => !!c),
    trackCount: data.playlist.length,
    peak: Math.round(data.peakUnisson),
  };
}

/** « 1 titre », « 12 titres » */
export const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

/* ------------------------------------------------------------ compte local */

export interface SavedNight {
  code: string;
  nightId: string | null;
  host: string;
  title: string;
  savedAt: number;
  covers: string[];
  trackCount: number;
  peak: number;
}

export interface Account {
  name: string;
  plan: "premium" | "free";
  createdAt: number;
  /** soirée Shaker Live qui a amené ce compte (acquisition) */
  via?: string | null;
}

const ACCOUNT_KEY = "deezer-demo:account";
const NIGHTS_KEY = "deezer-demo:nights";
const LIVE_KEY = "deezer-demo:live";

/** Compte par défaut : Léa, abonnée Premium, qui organise la soirée. */
export const HOST_ACCOUNT: Account = { name: "Léa", plan: "premium", createdAt: 0 };

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  window.localStorage.setItem(key, JSON.stringify(value));
  window.dispatchEvent(new Event("deezer-demo"));
}

export const store = {
  account: () => read<Account>(ACCOUNT_KEY, HOST_ACCOUNT),
  setAccount: (a: Account) => write(ACCOUNT_KEY, a),
  resetAccount: () => {
    window.localStorage.removeItem(ACCOUNT_KEY);
    window.localStorage.removeItem(NIGHTS_KEY);
    window.localStorage.removeItem(LIVE_KEY);
    window.dispatchEvent(new Event("deezer-demo"));
  },
  nights: () => read<SavedNight[]>(NIGHTS_KEY, []),
  saveNight: (n: SavedNight) =>
    write(NIGHTS_KEY, [n, ...read<SavedNight[]>(NIGHTS_KEY, []).filter((x) => x.code !== n.code)]),
  /** soirée Shaker Live en cours lancée depuis ce téléphone (hôte) */
  live: () => read<{ code: string; groupId: string } | null>(LIVE_KEY, null),
  setLive: (v: { code: string; groupId: string } | null) => write(LIVE_KEY, v),
};

/** Lecture réactive du stockage local (après montage, pas de SSR). */
export function useDemoStore<T>(pick: () => T): T | null {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    const sync = () => setValue(pick());
    sync();
    window.addEventListener("deezer-demo", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("deezer-demo", sync);
      window.removeEventListener("storage", sync);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return value;
}

/* ------------------------------------------------------- catalogue réel */

export interface CatalogTrack {
  id: number;
  title: string;
  artist: string;
  cover: string | null;
  bpm: number;
  energy: number;
}

let tracksCache: CatalogTrack[] | null = null;

export function useCatalogTracks(limit = 70): CatalogTrack[] {
  const [tracks, setTracks] = useState<CatalogTrack[]>(tracksCache ?? []);
  useEffect(() => {
    if (tracksCache) return;
    let alive = true;
    fetch(`/api/catalog/tracks?limit=${limit}`)
      .then((r) => (r.ok ? (r.json() as Promise<CatalogTrack[]>) : []))
      .then((list) => {
        tracksCache = list;
        if (alive) setTracks(list);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [limit]);
  return tracks;
}

/** Mélange stable (même ordre à chaque rendu) pour varier les rangées. */
export function rotate<T>(list: T[], by: number): T[] {
  if (!list.length) return list;
  const k = ((by % list.length) + list.length) % list.length;
  return [...list.slice(k), ...list.slice(0, k)];
}

export function dedupeByArtist(list: CatalogTrack[]): CatalogTrack[] {
  const seen = new Set<string>();
  return list.filter((t) => (seen.has(t.artist) ? false : (seen.add(t.artist), true)));
}
