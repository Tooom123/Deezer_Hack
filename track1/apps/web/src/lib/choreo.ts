/**
 * La règle qui fait la démo (MASTER_PROMPT §8) :
 * - indice de groupe élevé : tous les Deezy font le même mouvement, sur la même phase ;
 * - indice faible : chacun danse à sa manière, décalé de (1 − synchronie de l'invité) ;
 * - invité qui décroche : son Deezy ralentit, se désature, finit par s'asseoir.
 */
import { groupMove, pickMove, poseAt, REST, type Move, type Pose } from "./dance";

export const UNISON_THRESHOLD = 70;

export interface ChoreoInput {
  beats: number;
  bar: number;
  /** indice de groupe 0..100 */
  u: number;
  /** synchronie de l'invité 0..1 (null = inconnue) */
  sync: number | null | undefined;
  energy: number;
  dropped: boolean;
  /** poids des mouvements (signature de danse de l'ADN) */
  moves?: Record<string, number>;
  /** rang de l'invité (sel déterministe) */
  salt: number;
}

export interface ChoreoOutput {
  pose: Pose;
  move: Move;
  together: boolean;
  /** 0..1 : à quel point la Scène s'illumine pour ce Deezy */
  glow: number;
}

/** Décalage de phase propre à chaque invité quand le groupe n'est pas à l'unisson. */
export function phaseOffset(sync: number | null | undefined, salt: number): number {
  const s = sync == null ? 0.3 : Math.max(0, Math.min(1, sync));
  const dir = ((salt * 0.618) % 1) - 0.5; // −0.5..0.5, différent pour chacun
  return (1 - s) * dir;
}

export function choreograph(i: ChoreoInput): ChoreoOutput {
  if (i.dropped) {
    // ralenti : moitié de tempo, puis assis
    return { pose: poseAt("sit", i.beats / 2, 0.2), move: "sit", together: false, glow: 0 };
  }
  const together = i.u >= UNISON_THRESHOLD;
  if (together) {
    // chorégraphie de groupe : même mouvement, même phase pour tous
    const move = groupMove(i.bar);
    return { pose: poseAt(move, i.beats, Math.max(0.55, i.energy)), move, together, glow: 1 };
  }
  const beats = i.beats + phaseOffset(i.sync, i.salt);
  const move = pickMove(i.moves, Math.floor(beats / 4), i.salt + 1);
  const pose = poseAt(move, beats, i.energy);
  return { pose, move, together, glow: Math.max(0, (i.u - 30) / 40) };
}

export { REST };
