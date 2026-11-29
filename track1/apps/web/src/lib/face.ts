/**
 * Visage des persos (module pur, testable sans WebGL) : clignement des yeux et bouche qui
 * chante sur le temps. Tout part du temps musical (comme les chorégraphies) : la Scène 3D et
 * les planches 2D, filmées sur 4 temps, montrent exactement la même chose.
 */
import { hitEnvelope } from "./beatShape";

export interface FaceAnim {
  /** 0 = yeux ouverts, 1 = paupières fermées */
  blink: number;
  /** étirement vertical de la bouche (1 = dessin d'origine) */
  mouth: number;
  /** étirement des yeux en croissant (Nuit) : petit plissement joyeux sur le temps */
  squint: number;
}

const mod = (v: number, n: number) => ((v % n) + n) % n;

/** durée d'un clignement, en temps (≈ 190 ms à 120 BPM) */
export const BLINK_BEATS = 0.375;

/** moment du clignement dans la boucle de 4 temps, propre à chaque perso */
export function blinkOffset(salt: number): number {
  return 0.6 + mod(salt * 1.37, 2.6);
}

export function faceAnim(beats: number, salt: number, energy: number): FaceAnim {
  const amp = Math.max(0, Math.min(1, energy));
  // un clignement par boucle de 4 temps : se ferme puis se rouvre (demi-sinus)
  const x = mod(beats - blinkOffset(salt), 4) / BLINK_BEATS;
  const blink = x < 1 ? Math.sin(Math.PI * x) : 0;
  // la bouche s'ouvre sur chaque temps puis se referme, plus grand quand l'invité bouge
  const frac = mod(beats, 1);
  const pulse = hitEnvelope(frac, 4.5);
  const mouth = 0.88 + (0.22 + 0.3 * amp) * pulse;
  const squint = 0.92 + 0.22 * pulse;
  return { blink, mouth, squint };
}

/** graine stable d'un perso (pour décaler son clignement de celui des autres) */
export function faceSalt(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 997;
  return h;
}
