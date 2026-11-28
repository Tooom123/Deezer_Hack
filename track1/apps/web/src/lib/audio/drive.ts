/**
 * Mix vivant : la salle pilote le mix du morceau en cours, comme une voiture pilote le sien.
 * À l'arrêt il ne reste que le socle (basses) ; le mouvement des invités rouvre le corps
 * (voix, harmonie) puis l'éclat (aigus, cymbales) ; l'unisson libère le mix complet.
 *
 * Les couches sont des bandes de fréquences du vrai morceau (pas des pistes séparées) :
 * rien n'est généré, rien n'est ajouté.
 */

export interface DriveInput {
  /** interrupteur de la Console (flag `live_mix`) */
  enabled: boolean;
  /** mode de la soirée : le mix vivant ne s'applique qu'en mode « party » */
  mode: string;
  /** énergie de mouvement 0..1 des invités qui envoient un signal */
  energies: number[];
  /** indice Unisson 0..100 */
  u: number;
}

export interface DriveMix {
  /** socle : basses, toujours là */
  low: number;
  /** corps : voix et harmonie, ouvert par le mouvement */
  mid: number;
  /** éclat : aigus, ouvert par un mouvement franc ou par l'unisson */
  high: number;
  /** niveau d'ensemble : la pleine puissance se mérite à l'unisson */
  lift: number;
}

export const DRIVE_LAYERS = [
  { key: "low", label: "Socle" },
  { key: "mid", label: "Corps" },
  { key: "high", label: "Éclat" },
] as const;

interface TickLike {
  u: number;
  m?: number | null;
  perGuest?: Record<string, { energy?: number; sync?: number | null; plv?: number | null }>;
}

/** Entrée du mix vivant à partir de l'état temps réel (tick 4 Hz, mode, interrupteurs). */
export function driveInput(
  tick: TickLike | null,
  mode: string,
  flags: Record<string, boolean> | undefined,
): DriveInput {
  const enabled = flags?.live_mix ?? false;
  if (!tick || tick.m == null) return { enabled, mode, energies: [], u: tick?.u ?? 0 };
  // un invité sans capteur de mouvement n'a ni énergie ni synchronie : il ne freine pas le mix
  const sensed = Object.values(tick.perGuest ?? {}).filter(
    (g) => (g.energy ?? 0) > 0 || g.sync != null || g.plv != null,
  );
  const energies = sensed.length > 0 ? sensed.map((g) => g.energy ?? 0) : [0];
  return { enabled, mode, energies, u: tick.u };
}

const MID_FLOOR = 0.18;
const HIGH_FLOOR = 0.05;
const LIFT_FLOOR = 0.84; // −1,5 dB

function smoothstep(x: number, from: number, to: number): number {
  const t = Math.max(0, Math.min(1, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

/**
 * Gains des couches pour l'état courant de la salle.
 * `null` = mix d'origine (désactivé, hors mode soirée, ou aucun capteur de mouvement : on ne
 * punit pas une salle sans téléphone).
 */
export function driveMix(input: DriveInput): DriveMix | null {
  if (!input.enabled || input.mode !== "party") return null;
  const values = input.energies.filter((e) => Number.isFinite(e));
  if (values.length === 0) return null;
  const energy = values.reduce((a, b) => a + b, 0) / values.length;
  const sync = Math.max(0, Math.min(1, input.u / 100));
  const body = smoothstep(energy, 0.08, 0.4);
  const shine = Math.max(smoothstep(energy, 0.3, 0.7), smoothstep(sync, 0.5, 0.8));
  return {
    low: 1,
    mid: MID_FLOOR + (1 - MID_FLOOR) * body,
    high: HIGH_FLOOR + (1 - HIGH_FLOOR) * shine,
    lift: LIFT_FLOOR + (1 - LIFT_FLOOR) * smoothstep(sync, 0.6, 0.85),
  };
}
