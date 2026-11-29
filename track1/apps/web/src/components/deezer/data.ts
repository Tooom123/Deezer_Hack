"use client";

import { useEffect, useState } from "react";

/**
 * Données de la maquette « app Deezer » : compte local, soirées enregistrées, titres réels du catalogue.
 */


/** Titre vu par un invité (héritage de contexte vers son compte Deezer). */
export interface NightTrackRef {
  trackId: number;
  title: string;
  artist: string;
  cover?: string | null;
  coverProxy?: string | null;
}

/** Bilan de soirée renvoyé par /api/replays/{code} (champs utilisés ici). */
export interface NightReplay {
  id: string;
  code: string;
  hostName?: string | null;
  /** nom de la soirée choisi sur la Scène */
  title?: string | null;
  guestCount: number;
  peakUnisson: number;
  guests: {
    id: string;
    name: string;
    primary: string;
    intent?: "decompress" | "letgo" | "friends" | "meet" | null;
    takeoff?: (NightTrackRef & { energy: number; ts: number }) | null;
    topTracks?: (NightTrackRef & { energy: number })[];
  }[];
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
    covers: data.playlist
      .slice(0, 4)
      .map((t) => t.cover ?? null)
      .filter((c): c is string => !!c),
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

/** soirée lancée depuis ce téléphone (hôte) */
export interface LiveParty {
  code: string;
  title: string;
}

/** titre affiché dans le mini-lecteur (maquette : hors soirée, aucun son) */
export type PlayingTrack = Pick<CatalogTrack, "title" | "artist" | "cover">;

const ACCOUNT_KEY = "deezer-demo:account";
const NIGHTS_KEY = "deezer-demo:nights";
const LIVE_KEY = "deezer-demo:live";
const PLAYING_KEY = "deezer-demo:playing";
const IN_APP_KEY = "deezer-demo:in-app";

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
    window.localStorage.removeItem(PLAYING_KEY);
    window.dispatchEvent(new Event("deezer-demo"));
  },
  nights: () => read<SavedNight[]>(NIGHTS_KEY, []),
  saveNight: (n: SavedNight) =>
    write(NIGHTS_KEY, [n, ...read<SavedNight[]>(NIGHTS_KEY, []).filter((x) => x.code !== n.code)]),
  /** soirée Shaker Live en cours lancée depuis ce téléphone (hôte) */
  live: () => read<LiveParty | null>(LIVE_KEY, null),
  setLive: (v: LiveParty | null) => write(LIVE_KEY, v),
  playing: () => read<PlayingTrack | null>(PLAYING_KEY, null),
  setPlaying: (t: PlayingTrack) => write(PLAYING_KEY, t),
};

/** Ce téléphone utilise-t-il déjà l'app Deezer (hôte, ou invité inscrit) ? Sinon : invité à convertir. */
export function hasDeezerAccount(): boolean {
  if (typeof window === "undefined") return true;
  return (
    window.sessionStorage.getItem(IN_APP_KEY) !== null ||
    [ACCOUNT_KEY, LIVE_KEY, NIGHTS_KEY].some((k) => window.localStorage.getItem(k) !== null)
  );
}

/** L'app Deezer vient d'être ouverte sur cet appareil : le Space et les récaps s'y affichent ensuite. */
export const markInDeezerApp = () => window.sessionStorage.setItem(IN_APP_KEY, "1");

/** Lien vers la page « Garder ma soirée sur Deezer » (conversion de l'invité). */
export function welcomeHref(code: string, nightId: string | null, name = "", host = ""): string {
  const q = new URLSearchParams({ name, host });
  if (nightId) q.set("night", nightId);
  return `/app/welcome/${code}?${q.toString()}`;
}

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

/* ------------------------------------------------------- mixes et playlists */

export interface Mix {
  slug: string;
  title: string;
  subtitle: string;
  /** décalage dans le catalogue : la mosaïque et la page du mix montrent les mêmes titres */
  seed: number;
}

export const MADE_FOR_YOU: Mix[] = [
  { slug: "flow", title: "Flow", subtitle: "Ta musique, sans fin", seed: 9 },
  { slug: "decouvertes", title: "Découvertes", subtitle: "Fait pour toi", seed: 13 },
  { slug: "mix-du-jour", title: "Mix du jour", subtitle: "Fait pour toi", seed: 17 },
];

export const MY_PLAYLISTS: Mix[] = [
  { slug: "100-angele", title: "100 % Angèle", subtitle: "Playlist", seed: 1 },
  { slug: "rap-fr-du-moment", title: "Rap FR du moment", subtitle: "Playlist", seed: 5 },
  { slug: "afro-hits", title: "Afro Hits", subtitle: "Playlist", seed: 9 },
  { slug: "chill-du-dimanche", title: "Chill du dimanche", subtitle: "Playlist", seed: 13 },
];

export const UNIVERS: Mix[] = [
  "Pour toi",
  "Rap français",
  "Pop",
  "Afro",
  "Chill",
  "Les années 2000",
  "Latino",
  "Électro",
  "Happy",
  "Les essentiels",
].map((title, i) => ({ slug: `univers-${i}`, title, subtitle: "Univers", seed: i * 3 }));

export const mixHref = (slug: string) => `/app/mix/${slug}`;
export const artistMixHref = (t: CatalogTrack) => mixHref(`a${t.id}`);
export const mixCovers = (artists: CatalogTrack[], seed: number) =>
  rotate(artists, seed)
    .slice(0, 4)
    .map((t) => t.cover);

/** Un mix nommé, ou « 100 % artiste » (`a<id du titre>`) : ses titres viennent du catalogue réel. */
export function resolveMix(
  slug: string,
  tracks: CatalogTrack[],
): { title: string; subtitle: string; covers: (string | null)[]; tracks: CatalogTrack[] } | null {
  const artists = dedupeByArtist(tracks);
  const artistId = /^a(\d+)$/.exec(slug)?.[1];
  if (artistId) {
    const from = tracks.find((t) => t.id === Number(artistId));
    if (!from) return null;
    const at = artists.findIndex((t) => t.artist === from.artist);
    return {
      title: `100 % ${from.artist}`,
      subtitle: "Mix inspiré par l'artiste",
      covers: [from.cover],
      tracks: [
        ...tracks.filter((t) => t.artist === from.artist),
        ...rotate(artists, at + 1)
          .slice(0, 20)
          .filter((t) => t.artist !== from.artist),
      ],
    };
  }
  const mix = [...MADE_FOR_YOU, ...MY_PLAYLISTS, ...UNIVERS].find((m) => m.slug === slug);
  if (!mix) return null;
  const list = rotate(artists, mix.seed).slice(0, 24);
  return {
    title: mix.title,
    subtitle: mix.subtitle,
    covers: list.slice(0, 4).map((t) => t.cover),
    tracks: list,
  };
}

export function dedupeByArtist(list: CatalogTrack[]): CatalogTrack[] {
  const seen = new Set<string>();
  return list.filter((t) => (seen.has(t.artist) ? false : (seen.add(t.artist), true)));
}
