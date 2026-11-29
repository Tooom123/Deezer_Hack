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

/** Un trait du visage peint dans la texture (UV, origine en haut à gauche ; rayons en UV). */
export interface FaceFeature {
  /** « eye » : paupière qui cligne ; « stretch » : zone étirée (bouche, yeux en croissant) */
  kind: "eye" | "stretch";
  c: [number, number];
  /** rayons le long de l'axe « largeur » puis « hauteur » du trait */
  r: [number, number];
  /** rotation du trait dans la texture (rad) : -π/2 si le visage est peint de côté (Brume) */
  angle?: number;
  /** pour « stretch » : suit la bouche (chante) ou le plissement des yeux */
  drive?: "mouth" | "squint";
}

export interface FaceDef {
  /** un point de peau, pour combler (paupière, bouche refermée) */
  skin: [number, number];
  /**
   * peau unie de cette couleur à la place de la texture (seuls les traits clairs, yeux et
   * bouche, viennent de la texture) : pour une texture peinte par projection, dont les
   * coutures et les reflets cuits se voient sur la tête (Nuit)
   */
  flat?: string;
  /** bande (y local du maillage du visage) à lisser : rainure modelée par erreur (Nuit) */
  smoothBand?: [number, number];
  features: FaceFeature[];
}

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
  /** yeux et bouche animés (components/characters/faceFx.ts) */
  face?: FaceDef;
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
    // yeux mi-clos peints de côté (le haut de l'œil est vers u = 0) ; pas de bouche
    face: {
      skin: [0.975, 0.37],
      features: [
        { kind: "eye", c: [0.035, 0.365], r: [0.115, 0.066], angle: -Math.PI / 2 },
        { kind: "eye", c: [0.035, 0.665], r: [0.12, 0.066], angle: -Math.PI / 2 },
      ],
    },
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
    face: {
      skin: [0.16, 0.62],
      features: [
        { kind: "eye", c: [0.939, 0.6], r: [0.046, 0.075] },
        { kind: "eye", c: [0.05, 0.535], r: [0.048, 0.085] },
        { kind: "stretch", c: [0.058, 0.68], r: [0.062, 0.095], drive: "mouth" },
      ],
    },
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
    face: {
      skin: [0.17, 0.68],
      features: [
        { kind: "eye", c: [0.944, 0.615], r: [0.046, 0.082] },
        { kind: "eye", c: [0.069, 0.618], r: [0.046, 0.08] },
        { kind: "stretch", c: [0.03, 0.76], r: [0.068, 0.062], drive: "mouth" },
      ],
    },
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
    // grands yeux ; pas de bouche dans la texture
    face: {
      skin: [0.2, 0.5],
      features: [
        { kind: "eye", c: [0.928, 0.55], r: [0.066, 0.122] },
        { kind: "eye", c: [0.086, 0.548], r: [0.066, 0.122] },
      ],
    },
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
    // yeux fermés en croissant : ils se plissent sur le temps ; petit croissant de bouche
    face: {
      skin: [0.05, 0.45],
      flat: "#20223a",
      smoothBand: [0.27, 0.37],
      features: [
        { kind: "stretch", c: [0.93, 0.607], r: [0.062, 0.05], drive: "squint" },
        { kind: "stretch", c: [0.092, 0.605], r: [0.062, 0.05], drive: "squint" },
        { kind: "stretch", c: [0.133, 0.738], r: [0.034, 0.068], drive: "mouth" },
      ],
    },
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
