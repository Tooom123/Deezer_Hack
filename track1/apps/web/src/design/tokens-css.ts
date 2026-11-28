import {
  accent,
  brand,
  day,
  duration,
  easing,
  game,
  night,
  purple,
  radius,
  tertiary,
} from "./tokens.ts";

/** Construit le CSS Tailwind (@theme) et les variables de thème depuis les tokens. */
export function tokenCss(): string {
  const lines: string[] = [];
  lines.push(
    "/* ⚠️ Généré par scripts/gen-tokens.ts depuis src/design/tokens.ts — ne pas modifier. */",
  );
  lines.push("@theme {");
  for (const [k, v] of Object.entries(brand)) lines.push(`  --color-${k}: ${v};`);
  for (const [k, v] of Object.entries(purple)) lines.push(`  --color-purple-${k}: ${v};`);
  for (const [k, v] of Object.entries(tertiary)) lines.push(`  --color-${k}: ${v};`);
  for (const [k, v] of Object.entries(accent)) lines.push(`  --color-accent-${k}: ${v};`);
  for (const [k, v] of Object.entries(game)) lines.push(`  --color-game-${k}: ${v};`);
  for (const k of Object.keys(night)) lines.push(`  --color-${k}: var(--theme-${k});`);
  for (const [k, v] of Object.entries(radius)) lines.push(`  --radius-${k}: ${v};`);
  for (const [k, v] of Object.entries(duration)) {
    lines.push(`  --duration-${k}: ${v}ms;`);
    lines.push(`  --transition-duration-${k}: ${v}ms;`);
  }
  for (const [k, v] of Object.entries(easing)) lines.push(`  --ease-${k}: ${v};`);
  lines.push(
    '  --font-display: "Deezer Sans", var(--font-display-face), ui-sans-serif, system-ui, sans-serif;',
  );
  lines.push(
    '  --font-text: "Deezer Sans", var(--font-text-face), ui-sans-serif, system-ui, sans-serif;',
  );
  lines.push("}");
  lines.push(":root, .theme-night {");
  for (const [k, v] of Object.entries(night)) lines.push(`  --theme-${k}: ${v};`);
  lines.push("  color-scheme: dark;");
  lines.push("}");
  lines.push(".theme-day {");
  for (const [k, v] of Object.entries(day)) lines.push(`  --theme-${k}: ${v};`);
  lines.push("  color-scheme: light;");
  lines.push("}");
  return lines.join("\n") + "\n";
}
