/**
 * La vie d'un perso par-dessus sa danse (module pur, testable sans WebGL).
 *
 * L'animation du GLB donne le pas, `danceMoves` le déplacement. Ici, ce qui fait qu'un corps a
 * du poids : il s'écrase en retombant sur le temps et s'étire en l'air, il penche du côté où
 * il part, sa tête marque le temps avec un léger retard sur le corps et regarde autour d'elle,
 * son buste accompagne le balancement. Tout est recalculé depuis l'horloge de tempo (aucune
 * accumulation, donc aucune dérive), avec le même canon que `danceOffset`.
 */
import { hitEnvelope } from "./beatShape";
import { danceOffset } from "./danceMoves";

export interface DanceLife {
  /** échelle horizontale et verticale (écrasement à l'atterrissage, étirement en l'air) */
  sx: number;
  sy: number;
  /** hauteur ajoutée au saut (élan vers le premier temps de la mesure) */
  lift: number;
  /** inclinaison du corps dans le sens du déplacement (rad) : avant-arrière, gauche-droite */
  leanX: number;
  leanZ: number;
  /** tête : hochement sur le temps, regard, inclinaison en retard sur le corps (rad) */
  headNod: number;
  headYaw: number;
  headTilt: number;
  /** torsion du buste (rad) */
  twist: number;
  /** 0..1 depuis le dernier appui au sol, et force de cet appui (1 = premier temps) */
  step: number;
  impact: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const mod = (v: number, n: number) => ((v % n) + n) % n;

export const STILL: DanceLife = {
  sx: 1,
  sy: 1,
  lift: 0,
  leanX: 0,
  leanZ: 0,
  headNod: 0,
  headYaw: 0,
  headTilt: 0,
  twist: 0,
  step: 1,
  impact: 0,
};

export function danceLife(
  beats: number,
  salt: number,
  together: boolean,
  energy: number,
): DanceLife {
  const amp = clamp(energy, 0, 1);
  const b = together ? beats : beats + (salt % 2) * 2; // même canon que danceOffset
  const frac = mod(b, 1);
  const beatInBar = Math.floor(mod(b, 4));
  // le premier temps de la mesure pèse plus lourd que les autres
  const impact = beatInBar === 0 ? 1 : 0.6; // l'enveloppe part de 0 à chaque temps : pas de saut

  const land = hitEnvelope(frac, 9) * (0.05 + 0.07 * amp) * impact;
  const air = Math.sin(Math.PI * frac) * (0.025 + 0.03 * amp);
  const sy = 1 - land + air;
  const sx = 1 + land * 0.6 - air * 0.5;

  // élan : le saut qui mène au premier temps monte plus haut, surtout quand la salle danse ensemble
  const lift = beatInBar === 3 ? (0.05 + (together ? 0.09 : 0)) * amp * 4 * frac * (1 - frac) : 0;

  // le corps penche du côté où il part (vitesse du déplacement sur la piste)
  const d = 0.04;
  const o0 = danceOffset(beats, salt, together, energy);
  const o1 = danceOffset(beats + d, salt, together, energy);
  const leanZ = clamp((-(o1.x - o0.x) / d) * 0.2, -0.13, 0.13);
  const leanX = clamp(((o1.z - o0.z) / d) * 0.2, -0.13, 0.13);

  const headNod = 0.12 * impact * hitEnvelope(frac, 5) * (0.45 + 0.55 * amp);
  const headTilt = 0.1 * Math.sin((Math.PI * (b - 0.35)) / 2) * (0.5 + 0.5 * amp);
  // seul, il regarde autour de lui ; ensemble, tous regardent devant
  const headYaw = together ? 0 : 0.38 * Math.sin(2 * Math.PI * (beats / 16 + salt * 0.37));
  const twist = 0.08 * Math.sin((Math.PI * (b - 0.2)) / 2) * (0.4 + 0.6 * amp);

  return { sx, sy, lift, leanX, leanZ, headNod, headYaw, headTilt, twist, step: frac, impact };
}

/** Arrivée d'un perso : il tombe sur la piste et rebondit (0 → 1 avec dépassement, sur 0,7 s). */
export function entrance(ageS: number): { scale: number; drop: number } {
  const t = clamp(ageS / 0.7, 0, 1);
  if (t >= 1) return { scale: 1, drop: 0 };
  const fall = 1 - t / 0.55;
  const drop = t < 0.55 ? 2.4 * fall * fall : 0;
  const k = clamp((t - 0.55) / 0.45, 0, 1);
  const bounce = t < 0.55 ? 1 : 1 + 0.22 * Math.sin(k * Math.PI * 2) * (1 - k);
  return { scale: Math.min(1, t / 0.2) * bounce, drop };
}
