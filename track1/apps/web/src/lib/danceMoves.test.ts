import { describe, expect, it } from "vitest";
import { danceOffset, moveIndex } from "./danceMoves";

describe("déplacements sur la piste", () => {
  it("le saut retombe pile sur chaque temps", () => {
    for (let beat = 0; beat < 32; beat++) {
      expect(danceOffset(beat, 3, true, 1).y).toBeCloseTo(0, 6);
      expect(danceOffset(beat + 0.5, 3, true, 1).y).toBeGreaterThan(0.05);
    }
  });
  it("à l'unisson, tout le monde fait le même pas au même moment", () => {
    for (const b of [0.3, 5.7, 18.2, 40.9]) {
      expect(danceOffset(b, 0, true, 0.8)).toEqual(danceOffset(b, 5, true, 0.8));
    }
  });
  it("chacun son pas quand la salle n'est pas ensemble, et le pas change toutes les 4 mesures", () => {
    expect(moveIndex(0, 0, false)).not.toBe(moveIndex(0, 1, false));
    expect(moveIndex(0, 0, true)).not.toBe(moveIndex(16, 0, true));
    expect(moveIndex(15.9, 0, true)).toBe(moveIndex(0, 0, true));
  });
  it("reste près de sa place (pas de collision entre voisins)", () => {
    for (let b = 0; b < 64; b += 0.25) {
      const o = danceOffset(b, 2, false, 1);
      expect(Math.hypot(o.x, o.z)).toBeLessThan(0.45);
    }
  });
});
