/**
 * Calage de la boucle de Brume sur le tempo (module pur, testable sans WebGL).
 * Boucle du GLB : 4 s, rebond toutes les secondes, points bas à 0,5 / 1,5 / 2,5 / 3,5 s.
 */
/** la boucle du fichier dure une mesure : 4 temps */
export const BRUME_CLIP_BEATS = 4;
/** décalage (en temps) du point bas du rebond dans la boucle */
export const BRUME_DOWNBEAT = 0.5;

/** Position (s) dans la boucle pour un nombre de temps écoulés : point bas sur chaque temps. */
export function brumeClipTime(beats: number, clipDuration: number): number {
  const b = (((beats + BRUME_DOWNBEAT) % BRUME_CLIP_BEATS) + BRUME_CLIP_BEATS) % BRUME_CLIP_BEATS;
  return (b / BRUME_CLIP_BEATS) * clipDuration;
}
