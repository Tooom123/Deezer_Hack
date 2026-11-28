/**
 * Horloge de temps partagée : à partir du titre en cours (grille de temps, début de lecture en
 * temps serveur), donne la phase musicale à un instant. Pilote les Deezy, les ovals et les lumières.
 *
 *   phase = (t − premier temps) / durée d'un temps
 */

export interface BeatGrid {
  /** heure serveur (ms) à laquelle la position 0 du titre est jouée */
  startTs: number;
  /** position (s) du premier temps dans le titre */
  firstBeat: number;
  /** durée d'un temps (s) */
  beatPeriod: number;
  /** vitesse de lecture (±4 % pendant une transition) */
  rate?: number;
}

export interface BeatState {
  /** nombre de temps écoulés (continu) */
  beats: number;
  /** phase dans le temps courant, 0..1 */
  phase: number;
  /** temps dans la mesure (0..3) */
  beatInBar: number;
  /** numéro de mesure (0..) */
  bar: number;
  /** phase dans la phrase de 8 mesures, 0..1 */
  phrase: number;
  /** impulsion 1 → 0 juste après chaque temps (pour les pulsations) */
  pulse: number;
}

export const DEFAULT_GRID: BeatGrid = { startTs: 0, firstBeat: 0, beatPeriod: 0.5 };

export function beatAt(grid: BeatGrid, serverTs: number): BeatState {
  const rate = grid.rate ?? 1;
  const period = Math.max(0.2, grid.beatPeriod);
  const posS = ((serverTs - grid.startTs) / 1000) * rate;
  const beats = (posS - grid.firstBeat) / period;
  const whole = Math.floor(beats);
  const phase = beats - whole;
  const beatInBar = ((whole % 4) + 4) % 4;
  const bar = Math.floor(whole / 4);
  const phrase = (((beats / 32) % 1) + 1) % 1;
  const pulse = Math.exp(-phase * 6);
  return { beats, phase, beatInBar, bar, phrase, pulse };
}

/** Prochain temps (heure serveur) au plus tôt à `afterTs`, aligné sur un multiple de `every` temps. */
export function nextBeatTs(grid: BeatGrid, afterTs: number, every = 1): number {
  const rate = grid.rate ?? 1;
  const st = beatAt(grid, afterTs);
  const target = Math.ceil(st.beats / every) * every;
  const posS = grid.firstBeat + target * grid.beatPeriod;
  return grid.startTs + (posS / rate) * 1000;
}
