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
  const inBar = ((b % 4) + 4) % 4; // 0..4 dans la mesure
  let x = 0;
  let z = 0;
  let ry = 0;
  switch (moveIndex(beats, salt, together)) {
    case 0: {
      // pas chassé : 2 temps à gauche, 2 temps à droite
      x = 0.32 * amp * Math.sin((Math.PI * b) / 2);
      break;
    }
    case 1: {
      // avant-arrière, en se tournant un peu
      z = 0.28 * amp * Math.sin((Math.PI * b) / 2);
      ry = 0.25 * Math.sin((Math.PI * b) / 4);
      break;
    }
    case 2: {
      // le carré : un coin par temps
      const corner = Math.floor(inBar);
      const t = ease(inBar - corner);
      const pts = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const;
      const a = pts[corner % 4]!;
      const c = pts[(corner + 1) % 4]!;
      x = 0.22 * amp * (a[0] + (c[0] - a[0]) * t);
      z = 0.18 * amp * (a[1] + (c[1] - a[1]) * t);
      break;
    }
    default: {
      // le tour : un tour complet sur les temps 3 et 4 de chaque mesure paire
      const barIdx = Math.floor(b / 4);
      if (barIdx % 2 === 1 && inBar >= 2) ry = Math.PI * 2 * ease((inBar - 2) / 2);
      x = 0.12 * amp * Math.sin(Math.PI * b);
      break;
    }
  }
  // balancement de tout le corps sur 2 temps (sauf pendant le tour)
  const rz = ry === 0 ? 0.09 * amp * Math.sin((Math.PI * b) / 2) : 0;
  return { x, y, z, ry, rz };
}
