/**
 * Bibliothèque de mouvements procéduraux des Deezy, partagée par le rendu 3D et le repli 2D.
 * Toutes les poses sont fonction de la phase du temps (0..1) issue de l'horloge de temps partagée.
 */

export type Move = "bounce" | "sway" | "armsUp" | "spin" | "jump" | "headbang" | "sit";
export const MOVES: Move[] = ["bounce", "sway", "armsUp", "spin", "jump", "headbang"];

export interface Pose {
  /** translation verticale (unités du corps, + = haut) */
  y: number;
  /** inclinaison du corps (radians) */
  tilt: number;
  /** rotation autour de l'axe vertical (radians) */
  turn: number;
  /** écrasement : <1 = tassé, >1 = étiré */
  squash: number;
  /** angle des bras (radians, 0 = le long du corps, π = en l'air) */
  armL: number;
  armR: number;
  /** inclinaison de la tête/haut du corps (radians) */
  nod: number;
}

const TAU = Math.PI * 2;
const ease = (t: number) => 0.5 - 0.5 * Math.cos(TAU * t);
const kick = (t: number) => Math.exp(-((t % 1) * 7)); // impulsion sur le temps

export const REST: Pose = { y: 0, tilt: 0, turn: 0, squash: 1, armL: 0.25, armR: 0.25, nod: 0 };

/**
 * @param move  mouvement
 * @param beats nombre de temps écoulés (continu) : phase = beats % 1
 * @param energy 0..1, amplitude
 */
export function poseAt(move: Move, beats: number, energy: number): Pose {
  const e = 0.35 + 0.65 * Math.max(0, Math.min(1, energy));
  const p = ((beats % 1) + 1) % 1;
  switch (move) {
    case "bounce": {
      const k = kick(p);
      return {
        ...REST,
        y: 0.12 * e * (1 - ease(p)),
        squash: 1 - 0.12 * e * k,
        armL: 0.5 + 0.3 * k,
        armR: 0.5 + 0.3 * k,
      };
    }
    case "sway": {
      const s = Math.sin((TAU * beats) / 2);
      return {
        ...REST,
        tilt: 0.22 * e * s,
        y: 0.04 * e * (1 - ease(p)),
        armL: 0.6 - 0.3 * s,
        armR: 0.6 + 0.3 * s,
      };
    }
    case "armsUp": {
      const k = kick(p);
      return {
        ...REST,
        y: 0.08 * e * (1 - ease(p)),
        squash: 1 + 0.06 * e * k,
        armL: 2.6 + 0.3 * Math.sin(TAU * p),
        armR: 2.6 - 0.3 * Math.sin(TAU * p),
      };
    }
    case "spin": {
      // un tour complet sur la 2e mesure de chaque paire, posé sur les temps
      const inPair = (((beats / 8) % 1) + 1) % 1;
      const turn = inPair < 0.5 ? 0 : TAU * (0.5 - 0.5 * Math.cos(Math.PI * (inPair - 0.5) * 2));
      return { ...REST, turn, y: 0.08 * e * (1 - ease(p)), armL: 1.2, armR: 1.2 };
    }
    case "jump": {
      const air = Math.max(0, Math.sin(Math.PI * p));
      return {
        ...REST,
        y: 0.32 * e * air,
        squash: p < 0.12 ? 0.82 : 1 + 0.08 * air,
        armL: 1.6 + air,
        armR: 1.6 + air,
      };
    }
    case "headbang": {
      const k = kick(p);
      return {
        ...REST,
        nod: 0.4 * e * k,
        tilt: 0.05 * Math.sin((TAU * beats) / 2),
        squash: 1 - 0.08 * k,
        armL: 0.9,
        armR: 0.9,
      };
    }
    case "sit":
      return { ...REST, y: -0.22, squash: 0.78, armL: 0.1, armR: 0.1, nod: 0.25 };
  }
}

/** Choisit le mouvement selon la signature de danse (poids) et la mesure en cours. */
export function pickMove(weights: Record<string, number> | undefined, bar: number, salt = 0): Move {
  const entries = Object.entries(weights ?? {}).filter(([m]) => (MOVES as string[]).includes(m));
  if (entries.length === 0) return MOVES[(bar + salt) % MOVES.length]!;
  // on change de mouvement toutes les 2 mesures, de façon déterministe
  const slot = Math.floor(bar / 2) + salt * 7;
  const total = entries.reduce((s, [, w]) => s + w, 0);
  const r = (Math.abs(Math.sin(slot * 12.9898 + salt * 78.233)) * 43758.5453) % 1;
  let acc = 0;
  for (const [m, w] of entries) {
    acc += w / total;
    if (r <= acc) return m as Move;
  }
  return entries[0]![0] as Move;
}

/** Mouvement commun du groupe (chorégraphie) : change toutes les 2 mesures, même pour tous. */
export function groupMove(bar: number): Move {
  const seq: Move[] = ["bounce", "armsUp", "sway", "jump", "bounce", "headbang", "spin", "armsUp"];
  return seq[Math.floor(bar / 2) % seq.length]!;
}
