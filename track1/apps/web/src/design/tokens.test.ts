import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { tokenCss } from "./tokens-css";
import { brand } from "./tokens";

describe("tokens", () => {
  it("tokens.css est synchronisé avec tokens.ts (lancer pnpm gen:tokens)", () => {
    const css = readFileSync(new URL("../app/tokens.css", import.meta.url), "utf8");
    expect(css).toBe(tokenCss());
  });
  it("garde les couleurs de marque vérifiées", () => {
    expect(brand.purple).toBe("#A238FF");
    expect(brand.acid).toBe("#FCFF60");
  });
});
