// Génère src/app/tokens.css (bloc @theme Tailwind v4) depuis src/design/tokens.ts.
// Lancement : node --experimental-strip-types scripts/gen-tokens.ts
import { writeFileSync } from "node:fs";
import { tokenCss } from "../src/design/tokens-css.ts";

const out = new URL("../src/app/tokens.css", import.meta.url);
writeFileSync(out, tokenCss());
console.log("tokens.css écrit");
