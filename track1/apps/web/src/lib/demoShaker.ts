/**
 * Données de démo « Shaker Live » partagées par la Scène, le parcours hôte et l'écran de conversion.
 * Pas d'API Shaker : groupe et mix reconstitués pour la démo (voir PLAN_DEMO.md § 5).
 */
export const DEMO_SHAKER = {
  groupName: "Les potes de Léa",
  hostName: "Léa",
  members: 9,
  mixSize: 70,
  /** Compatibilité « sur le papier » calculée par Shaker (favoris en commun). */
  paperCompat: 64,
} as const;

/** Libellés uniques, pour ne jamais écrire deux fois la même promesse différemment. */
export const DEMO_COPY = {
  product: "Shaker Live",
  pitch: "Shaker prépare la soirée, Shaker Live la joue.",
  tagline: "Plus de rythme, moins d'algorithme : c'est la salle qui choisit.",
  keep: "Garder ma soirée sur Deezer",
  together: "ensemble",
} as const;
