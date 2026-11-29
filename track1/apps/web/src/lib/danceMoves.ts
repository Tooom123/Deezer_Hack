/**
 * Déplacements des persos sur la piste (module pur, testable sans WebGL).
 *
 * Le corps danse déjà avec l'animation du GLB ; ici, chaque perso se déplace sur la piste en
 * rythme : un enchaînement de pas qui change toutes les 4 mesures (16 temps), un petit saut
 * qui retombe pile sur chaque temps, et un tour complet à la fin des phrases. Quand toute la
 * salle danse ensemble, tous font le même pas au même moment (chorégraphie de groupe).
 */
export interface DanceOffset {
  x: number;
  y: number;
  z: number;
  /** rotation (rad) autour de l'axe vertical */
  ry: number;
  /** balancement (rad) de gauche à droite */
  rz: number;
}

export const MOVE_NAMES = ["pas chassé", "avant-arrière", "le carré", "le tour"] as const;

const ease = (t: number) => t * t * (3 - 2 * t);

/** Pas en cours (0..3) : change toutes les 4 mesures ; décalé par invité, sauf à l'unisson. */
export function moveIndex(beats: number, salt: number, together: boolean): number {
  const phrase = Math.floor(beats / 16);
  return (((phrase + (together ? 0 : salt)) % 4) + 4) % 4;
}

/** Déplacement d'un pas donné (sans le saut ni le balancement). */
function moveOffset(
  move: number,
  b: number,
  amp: number,
): { x: number; z: number; ry: number; spin: number } {
  const inBar = ((b % 4) + 4) % 4; // 0..4 dans la mesure
  switch (move) {
    case 0:
      // pas chassé : 2 temps à gauche, 2 temps à droite
      return { x: 0.32 * amp * Math.sin((Math.PI * b) / 2), z: 0, ry: 0, spin: 0 };
    case 1:
      // avant-arrière, en se tournant un peu
      return {
        x: 0,
        z: 0.28 * amp * Math.sin((Math.PI * b) / 2),
        ry: 0.25 * Math.sin((Math.PI * b) / 4),
        spin: 0,
      };
    case 2: {
      // le carré, un coin par temps, centré (commence et finit au milieu : pas de téléportation)
      const corner = Math.floor(inBar);
      const t = ease(inBar - corner);
      const pts = [
        [0, -1],
        [1, 0],
        [0, 1],
        [-1, 0],
      ] as const;
      const p0 = pts[corner % 4]!;
      const p1 = pts[(corner + 1) % 4]!;
      return {
        x: 0.24 * amp * (p0[0] + (p1[0] - p0[0]) * t),
        z: 0.2 * amp * (p0[1] + (p1[1] - p0[1]) * t),
        ry: 0,
        spin: 0,
      };
    }
    default: {
      // le tour : un tour complet sur les temps 3 et 4 de chaque mesure paire
      const barIdx = Math.floor(b / 4);
      const s = barIdx % 2 === 1 && inBar >= 2 ? (inBar - 2) / 2 : 0;
      return {
        x: 0.12 * amp * Math.sin(Math.PI * b),
        z: 0,
        ry: s > 0 ? Math.PI * 2 * ease(s) : 0,
        spin: Math.sin(Math.PI * s),
      };
    }
  }
}

export function danceOffset(
  beats: number,
  salt: number,
  together: boolean,
  energy: number,
): DanceOffset {
  const amp = 0.65 + 0.35 * Math.max(0, Math.min(1, energy)); // danse même sans capteur
  const b = together ? beats : beats + (salt % 2) * 2; // en canon de 2 temps quand c'est libre
  const frac = ((b % 1) + 1) % 1;
  // saut : décolle après le temps, retombe sur le temps suivant (parabole)
  const y = 0.17 * amp * 4 * frac * (1 - frac);
  const cur = moveOffset(moveIndex(beats, salt, together), b, amp);
  // changement de pas toutes les 4 mesures : fondu sur 2 temps depuis le pas précédent
  const inPhrase = ((beats % 16) + 16) % 16;
  let { x, z, ry } = cur;
  let spin = cur.spin;
  if (inPhrase < 2) {
    const prev = moveOffset(moveIndex(beats - 16, salt, together), b, amp);
    const w = ease(inPhrase / 2);
    x = prev.x + (x - prev.x) * w;
    z = prev.z + (z - prev.z) * w;
    ry = (prev.ry % (Math.PI * 2)) + (ry - (prev.ry % (Math.PI * 2))) * w;
    spin = prev.spin + (spin - prev.spin) * w;
  }
  // balancement de tout le corps sur 2 temps, qui s'efface en douceur pendant le tour
  const rz = 0.09 * amp * Math.sin((Math.PI * b) / 2) * (1 - spin);
  return { x, y, z, ry, rz };
}
