import type { ReplayData, ReplayMoment } from "@/components/replay/types";
import type { DeezyDNA } from "@/protocol/messages";

/** Un invité d'une soirée ; `deezyId` est vide pour les invités simulés ou sans profil. */
export interface Person {
  guestId?: string | null;
  deezyId: string | null;
  name: string;
  primary: string;
  shape: string;
  character?: string | null;
  dna?: Partial<DeezyDNA> | null;
  sync?: number | null;
  energy?: number | null;
}

export interface Friend extends Person {
  deezyId: string;
  handle: string;
  /** nombre de soirées partagées */
  nights: number;
  lastAt: number;
}

export interface TrackRef {
  id: number | null;
  title: string;
  artist: string;
  cover?: string | null;
  coverProxy?: string | null;
  avgUnisson?: number | null;
  startedAt?: number | null;
  deezerUrl?: string | null;
  plays?: number;
}

export interface CardReaction {
  emoji: string;
  count: number;
  mine: boolean;
}

export type CardKind = "photo" | "track" | "quote";

/** Une carte du Space : une photo (avec le titre qui passait), un titre épinglé ou un mot. */
export interface SpaceCard {
  id: string;
  nightId: string | null;
  nightTitle?: string | null;
  kind: CardKind;
  authorId: string;
  authorName: string;
  authorDna?: Partial<DeezyDNA> | null;
  createdAt: number;
  color: string | null;
  photoUrl: string | null;
  caption?: string | null;
  text?: string | null;
  track: TrackRef | null;
  unisson?: number | null;
  djLine?: string | null;
  /** prise pendant un moment photo du DJ */
  prompted: boolean;
  late: boolean;
  stickers: string[];
  reactions: CardReaction[];
}

export interface NowPlaying {
  title: string;
  artist: string;
  cover?: string | null;
  coverProxy?: string | null;
  live: boolean;
  nightId?: string;
  nightTitle?: string;
}

export interface NightBrief {
  id: string;
  code: string;
  title: string;
  hostName?: string | null;
  live: boolean;
  startedAt: number;
  endedAt: number | null;
  lastAt: number | null;
  guestCount: number;
  guests: Person[];
  cover: string | null;
  covers: string[];
  trackCount: number;
  photoCount: number;
  peakUnisson?: number | null;
}

export interface NightDetail extends NightBrief {
  member: boolean;
  joinCode: string | null;
  nowPlaying: NowPlaying | null;
  tracks: TrackRef[];
  topMoments: ReplayMoment[];
  djRecap?: string | null;
  stickers: string[];
  reactions: { emoji: string; count: number }[];
  cards: SpaceCard[];
  replay: ReplayData | null;
}

export interface ProfileInfo {
  id: string;
  name: string;
  handle: string;
  dna: Partial<DeezyDNA>;
  xp: number;
  level: number;
  accessories: string[];
  parties: number;
  stickers: string[];
}

export interface ProfileFeed {
  profile: ProfileInfo;
  nowPlaying: NowPlaying | null;
  nights: NightBrief[];
  favorites: TrackRef[];
  /** mes cartes (mon Space) */
  cards: SpaceCard[];
  /** les derniers moments de toutes mes soirées (le fil) */
  updates: SpaceCard[];
  friends: Friend[];
}
