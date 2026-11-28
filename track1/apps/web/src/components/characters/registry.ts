/**
 * Personnages 3D (GLB) proposés aux invités. Pour en ajouter un : déposer le .glb dans
 * public/characters/, l'ajouter ici et dans `Character` (apps/api/deezy_api/protocol.py),
 * puis `make gen-protocol`, et régénérer sa planche 2D (téléphone, accueil, replay, profil) :
 * `node scripts/sprites.mjs` (serveur de dev lancé) → public/characters/<id>.webp.
 *
 * Calage sur le tempo : chaque boucle d'animation est mesurée dans les images clés du fichier
 * (points bas du rebond), pour que le rebond tombe pile sur chaque temps de la musique.
 */
import type { DanceId } from "@/lib/dances";
import type { DeezyDNA } from "@/protocol/messages";

export type CharacterId = NonNullable<DeezyDNA["character"]>;

export interface CharacterDef {
  id: CharacterId;
  name: string;
  /** sa danse, en deux mots, affichée à l'onboarding */
  move: string;
  url: string;
  /** planche d'animation 2D : 8 colonnes, une image par 1/8 de temps, sur `sheetBeats` temps */
  sheet: string;
  sheetBeats: number;
  /** couleur dominante (halo, étiquette, fond de carte) */
  color: string;
  /** nombre de temps musicaux dans une boucle du fichier */
  clipBeats: number;
  /** décalage (en temps) du point bas du rebond dans la boucle */
  downbeat: number;
  /** le fichier déplace tout le corps (moonwalk) : on le garde sur place */
  lockRoot?: boolean;
  /** chorégraphie appliquée aux articulations (lib/dances.ts), à la place de la boucle du fichier */
  dance: DanceId;
}

export const CHARACTERS: readonly CharacterDef[] = [
  {
    id: "brume",
    dance: "balance",
    name: "Brume",
    move: "le pas balancé",
    url: "/characters/brume.glb",
    sheet: "/characters/brume.webp",
    sheetBeats: 4,
    color: "#B98CE0",
    // boucle de 4 s, rebond chaque seconde, points bas à 0,5 / 1,5 / 2,5 / 3,5 s
    clipBeats: 4,
    downbeat: 0.5,
  },
  {
    id: "rouge",
    dance: "runningman",
    name: "Rouge",
    move: "le running man",
    url: "/characters/rouge.glb",
    sheet: "/characters/rouge.webp",
    sheetBeats: 4,
    color: "#E8122D",
    // boucle de 8 s, rebond tous les 1/3 s (points bas à 0, 1/3, 2/3… s) : 24 temps
    clipBeats: 24,
    downbeat: 0,
  },
  {
    id: "jaune",
    dance: "twist",
    name: "Jaune",
    move: "le twist disco",
    url: "/characters/jaune.glb",
    sheet: "/characters/jaune.webp",
    sheetBeats: 4,
    color: "#FFD21F",
    // boucle de 8 s, rebond tous les 2/3 s (points bas à 0,04 / 0,71 / 1,38… s) : 12 temps
    clipBeats: 12,
    downbeat: 0.0625,
  },
  {
    id: "vert",
    dance: "charleston",
    name: "Vert",
    move: "le charleston",
    url: "/characters/vert.glb",
    sheet: "/characters/vert.webp",
    sheetBeats: 4,
    color: "#8DB33A",
    // boucle de 8 s, point bas principal tous les 2/3 s (0 / 0,67 / 1,33… s) : 12 temps
    clipBeats: 12,
    downbeat: 0,
  },
  {
    id: "nuit",
    dance: "moonwalk",
    name: "Nuit",
    move: "le moonwalk",
    url: "/characters/nuit.glb",
    sheet: "/characters/nuit.webp",
    sheetBeats: 4,
    color: "#3B3F9E",
    // boucle de 8 s, un pas tous les 2/3 s : 12 temps ; le fichier recule de 3 m, on le fixe
    clipBeats: 12,
    downbeat: 0,
    lockRoot: true,
  },
];

export const DEFAULT_CHARACTER: CharacterId = "brume";

export function characterOf(
  dna?: { character?: string | null; seed?: number | null } | null,
): CharacterDef {
  const id = dna?.character;
  const found = id ? CHARACTERS.find((c) => c.id === id) : undefined;
  if (found) return found;
  const seed = Math.abs(dna?.seed ?? 0);
  return CHARACTERS[seed % CHARACTERS.length]!;
}

/** Position (s) dans la boucle pour un nombre de temps écoulés : point bas sur chaque temps. */
export function clipTime(beats: number, clipDuration: number, def: CharacterDef): number {
  const n = def.clipBeats;
  const b = (((beats + def.downbeat) % n) + n) % n;
  return (b / n) * clipDuration;
}

/** dimensions de la planche (scripts/sprites.mjs) */
export const SHEET = { perBeat: 8, cols: 8, w: 240, h: 300 } as const;

/** Image de la planche à afficher pour un nombre de temps écoulés. */
export function sheetFrame(beats: number, def: CharacterDef): number {
  const n = def.sheetBeats * SHEET.perBeat;
  // les planches sont filmées depuis la chorégraphie (temps 0 = point bas) : pas de décalage
  const i = Math.floor(beats * SHEET.perBeat);
  return ((i % n) + n) % n;
}

export function isCharacterId(v: unknown): v is CharacterId {
  return CHARACTERS.some((c) => c.id === v);
}
