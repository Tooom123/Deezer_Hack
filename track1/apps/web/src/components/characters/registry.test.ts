import { describe, expect, it } from "vitest";
import { CHARACTERS, characterOf, clipTime } from "./registry";

const brume = CHARACTERS.find((c) => c.id === "brume")!;
const rouge = CHARACTERS.find((c) => c.id === "rouge")!;

describe("personnages sur le tempo", () => {
  it("Brume : point bas du rebond (0,5 s dans sa boucle de 4 s) sur chaque temps", () => {
    for (let beat = 0; beat < 12; beat++) {
      expect((clipTime(beat, 4, brume) % 1).toFixed(3)).toBe("0.500");
    }
  });
  it("Rouge : point bas tous les 1/3 s de sa boucle de 8 s, un par temps", () => {
    for (let beat = 0; beat < 30; beat++) {
      const t = clipTime(beat, 8, rouge);
      expect(Math.abs(t * 3 - Math.round(t * 3))).toBeLessThan(1e-9);
    }
    expect(clipTime(1, 8, rouge) - clipTime(0, 8, rouge)).toBeCloseTo(1 / 3);
  });
  it("Jaune, Vert, Nuit : un point bas par temps (2/3 s dans leur boucle de 8 s = 12 temps)", () => {
    for (const id of ["jaune", "vert", "nuit"]) {
      const c = CHARACTERS.find((x) => x.id === id)!;
      expect(c.clipBeats).toBe(12);
      expect(clipTime(1, 8, c) - clipTime(0, 8, c)).toBeCloseTo(2 / 3);
    }
    expect(CHARACTERS.find((x) => x.id === "nuit")!.lockRoot).toBe(true);
  });
  it("cinq persos, chacun avec sa planche", () => {
    expect(CHARACTERS.map((c) => c.id)).toEqual(["brume", "rouge", "jaune", "vert", "nuit"]);
    for (const c of CHARACTERS) expect(c.sheet).toBe(`/characters/${c.id}.webp`);
  });
  it("reste dans la boucle, même avec des temps négatifs (décalage de phase)", () => {
    for (const c of CHARACTERS) {
      for (const b of [-3.7, -0.2, 0, 2.9, 1001.3]) {
        const t = clipTime(b, 4, c);
        expect(t).toBeGreaterThanOrEqual(0);
        expect(t).toBeLessThan(4);
      }
    }
  });
  it("choix du personnage : celui de l'invité, sinon tiré de sa graine", () => {
    expect(characterOf({ character: "rouge", seed: 0 }).id).toBe("rouge");
    expect(characterOf({ character: null, seed: 1 }).id).toBe(CHARACTERS[1]!.id);
    expect(characterOf(null).id).toBe(CHARACTERS[0]!.id);
  });
});
