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

export interface ReplayGenre {
  genre: string;
  label: string;
  /** part du temps joué, en % */
  share: number;
}

export interface ReplayPodiumGuest {
  guestId: string;
  name: string;
  rank: number;
  /** implication : moyenne synchro avec le groupe + mouvement, sur 100 */
  score: number;
  sync?: number | null;
  energy?: number | null;
  primary: string;
  shape: string;
  dna?: DeezyDNA | null;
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
  /** nom de la soirée choisi sur la Scène */
  title?: string | null;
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
  /** top 3 des genres (absent des replays antérieurs au 28/11) */
  topGenres?: ReplayGenre[];
  /** podium des 3 invités les plus impliqués */
  podium?: ReplayPodiumGuest[];
}
