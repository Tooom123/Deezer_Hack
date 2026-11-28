import type { DeezyDNA } from "@/protocol/messages";

export interface ReplayMoment {
  trackId?: number;
  title: string;
  artist: string;
  cover?: string | null;
  coverProxy?: string | null;
  peakUnisson: number;
  ts: number;
  label: string;
}

export interface ReplayTrack {
  id: number;
  title: string;
  artist: string;
  cover?: string | null;
  coverProxy?: string | null;
  avgUnisson: number;
  deezerUrl: string;
}

export interface ReplayGuest {
  id: string;
  name: string;
  primary: string;
  shape: string;
  dna?: DeezyDNA | null;
  sync?: number | null;
  energy?: number | null;
}

export interface ReplayCurvePoint {
  ts: number;
  u: number;
  ambiance: string;
  trackId?: number | null;
  trackTitle?: string | null;
  artist?: string | null;
}

export interface ReplayData {
  id: string;
  code: string;
  lang?: string;
  startedAt?: number;
  createdAt: number;
  guestCount: number;
  guests: ReplayGuest[];
  peakUnisson: number;
  peakTs?: number;
  topMoments: ReplayMoment[];
  mostSung: {
    trackId?: number;
    title: string;
    artist: string;
    cover?: string | null;
    coverProxy?: string | null;
    score: number;
  } | null;
  chorusMoment?: {
    trackId?: number;
    title: string;
    artist: string;
    cover?: string | null;
    coverProxy?: string | null;
    score: number;
    ts: number;
  } | null;
  bestRhythm: { guestId: string; name: string; sync: number } | null;
  mostEnergetic?: { guestId: string; name: string; energy: number } | null;
  blindtestWinner: { guestId: string; name: string; score: number } | null;
  djRecap: string;
  playlist: ReplayTrack[];
  curve: ReplayCurvePoint[];
  /** Playlist enregistrée sur le compte Deezer de la Scène (une fois créée) */
  deezerPlaylist?: { id: string; url: string; added: number } | null;
}
