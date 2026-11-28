/**
 * Personnages 3D (GLB) proposés aux invités. Pour en ajouter un : déposer le .glb dans
 * public/characters/, l'ajouter ici et dans `Character` (apps/api/deezy_api/protocol.py),
 * puis `make gen-protocol`, et régénérer sa planche 2D (téléphone, accueil, replay, profil) :
 * `node scripts/sprites.mjs` (serveur de dev lancé) → public/characters/<id>.webp.
 *
 * Calage sur le tempo : chaque boucle d'animation est mesurée dans les images clés du fichier
 * (points bas du rebond), pour que le rebond tombe pile sur chaque temps de la musique.
 */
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
}

export const CHARACTERS: readonly CharacterDef[] = [
  {
    id: "brume",
    name: "Brume",
    move: "le pas balancé",
    url: "/characters/brume.glb",
    sheet: "/characters/brume.webp",
    sheetBeats: 2, // la danse se répète tous les 2 temps
    color: "#B98CE0",
    // boucle de 4 s, rebond chaque seconde, points bas à 0,5 / 1,5 / 2,5 / 3,5 s
    clipBeats: 4,
    downbeat: 0.5,
  },
  {
    id: "rouge",
    name: "Rouge",
    move: "le running man",
    url: "/characters/rouge.glb",
    sheet: "/characters/rouge.webp",
    sheetBeats: 4, // la danse se répète tous les 4 temps
    color: "#E8122D",
    // boucle de 8 s, rebond tous les 1/3 s (points bas à 0, 1/3, 2/3… s) : 24 temps
    clipBeats: 24,
    downbeat: 0,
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
  const i = Math.floor((beats + def.downbeat) * SHEET.perBeat);
  return ((i % n) + n) % n;
}

export function isCharacterId(v: unknown): v is CharacterId {
  return CHARACTERS.some((c) => c.id === v);
}
