/**
 * Tokens de design Deezy — source unique.
 * - Tailwind : `pnpm gen:tokens` écrit src/app/tokens.css (@theme) à partir de ce fichier.
 * - 3D (R3F) : importer directement `tokens` (couleurs des Deezy et des lumières).
 * Valeurs de marque vérifiées sur deezerbrand.com (voir docs/DESIGN.md).
 */

export const brand = {
  purple: "#A238FF",
  black: "#000000",
  white: "#FFFFFF",
  orange: "#FF673D",
  teal: "#96F9F3",
  acid: "#FCFF60",
} as const;

/** Nuances violettes relevées dans la palette tertiaire du portail de marque. */
export const purple = {
  50: "#F6EDFF",
  100: "#EAD1FF",
  200: "#D09AFF",
  500: "#A238FF",
  700: "#6E14BD",
  800: "#5A0AA3",
  900: "#4E0193",
  950: "#1E0039",
} as const;

/** Tertiaires dérivées (valeurs officielles non lisibles) — réservées aux palettes des Deezy. */
export const tertiary = {
  pink: "#FF8FD8",
  red: "#FF3D5A",
  blue: "#5C7CFF",
  grey: "#B9B4C2",
} as const;

/** Rôles sémantiques : chaque couleur désigne une chose (docs/DESIGN.md §3). */
export const semantic = {
  unisson: brand.purple,
  beat: brand.acid, // ce qui est calé sur le temps, mouvement M, « en direct »
  pulse: brand.orange, // pouls H, décrochage
  voice: brand.teal, // DJ, micro, chorale V
} as const;

/** Neutres de soirée (thème sombre) et de jour (thème clair). */
export const night = {
  bg: "#0F0D13",
  raised: "#1B191F",
  surface: "#29282D",
  line: "#3A393D",
  edge: "#555257",
  muted: "#A9A6AA",
  text: "#FDFCFE",
} as const;

export const day = {
  bg: "#FFFFFF",
  raised: "#F5F2F8",
  surface: "#ECE9F0",
  line: "#E2DFE6",
  edge: "#C7C5CB",
  muted: "#656367",
  text: "#0F0D13",
} as const;

export const accent = {
  hover: "#9333E8",
  text: "#BB73FF",
} as const;

export const game = {
  blue: "#3448FC",
} as const;

/** Genres → palette des Deezy. */
export const genrePalette: Record<string, readonly [string, string]> = {
  pop: [tertiary.pink, purple[200]],
  rap: [brand.orange, brand.acid],
  electro: [brand.teal, purple[500]],
  rock: [tertiary.red, brand.orange],
  funk: [brand.acid, brand.orange],
  mpb: [tertiary.blue, brand.teal],
  chanson: [purple[200], tertiary.pink],
  jazz: [tertiary.blue, purple[100]],
  autre: [tertiary.grey, purple[200]],
};

/** Couleurs proposées à l'onboarding pour le Deezy (couleur dominante). */
export const deezyColors = [
  brand.purple,
  brand.orange,
  brand.teal,
  brand.acid,
  tertiary.pink,
  tertiary.blue,
  tertiary.red,
  purple[100],
] as const;

export const radius = {
  beat: "24px",
  field: "16px",
  button: "12px",
  card: "8px",
  cover: "8px",
  tag: "4px",
  chip: "999px",
} as const;

export const duration = {
  instant: 100,
  quick: 150,
  base: 200,
  enter: 300,
  scene: 500,
  duck: 150,
} as const;

type Bezier = [number, number, number, number];

export const tween: Record<"enter" | "quick", { duration: number; ease: Bezier }> = {
  enter: { duration: 0.3, ease: [0.165, 0.84, 0.44, 1] },
  quick: { duration: 0.15, ease: [0, 0, 0.2, 1] },
};

export const easing = {
  out: "cubic-bezier(0,0,.2,1)",
  "in-out": "cubic-bezier(.4,0,.2,1)",
  "out-quart": "cubic-bezier(.165,.84,.44,1)",
  "in-out-quart": "cubic-bezier(.77,0,.175,1)",
} as const;

export const tokens = {
  brand,
  purple,
  tertiary,
  semantic,
  night,
  day,
  accent,
  game,
  genrePalette,
  deezyColors,
  radius,
  duration,
  tween,
  easing,
};
export default tokens;
