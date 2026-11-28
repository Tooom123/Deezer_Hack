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
  bg: "#000000",
  raised: "#0E0A14",
  surface: "#171021",
  line: "#2A2236",
  muted: "#9C93AB",
  text: "#FFFFFF",
} as const;

export const day = {
  bg: "#FFFFFF",
  raised: "#F6EDFF",
  surface: "#EFE6FA",
  line: "#E1D6EE",
  muted: "#5E5470",
  text: "#000000",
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
  beat: "28px",
  card: "20px",
  chip: "999px",
  field: "16px",
} as const;

export const duration = {
  instant: 90,
  quick: 180,
  enter: 280,
  scene: 600,
  duck: 150,
} as const;

export const spring = {
  enter: { type: "spring", stiffness: 420, damping: 28 },
  pop: { type: "spring", stiffness: 600, damping: 18 },
} as const;

export const easing = {
  warp: "cubic-bezier(.2,1.4,.4,1)",
  out: "cubic-bezier(.16,1,.3,1)",
} as const;

export const tokens = {
  brand,
  purple,
  tertiary,
  semantic,
  night,
  day,
  genrePalette,
  deezyColors,
  radius,
  duration,
  spring,
  easing,
};
export default tokens;
