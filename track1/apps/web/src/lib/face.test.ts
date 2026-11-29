import { describe, expect, it } from "vitest";
import { BLINK_BEATS, blinkOffset, faceAnim, faceSalt } from "./face";

describe("faceAnim", () => {
  it("cligne une fois par boucle de 4 temps, yeux ouverts le reste du temps", () => {
    const salt = faceSalt("rouge");
    const o = blinkOffset(salt);
    expect(faceAnim(o + BLINK_BEATS / 2, salt, 0.5).blink).toBeCloseTo(1);
    expect(faceAnim(o + BLINK_BEATS / 2 + 4, salt, 0.5).blink).toBeCloseTo(1);
    let closed = 0;
    for (let b = 0; b < 4; b += 1 / 8) if (faceAnim(b, salt, 0.5).blink > 0.5) closed++;
    expect(closed).toBeGreaterThanOrEqual(1);
    expect(closed).toBeLessThanOrEqual(3);
  });

  it("le clignement reste dans la boucle des planches (4 temps)", () => {
    for (const id of ["brume", "rouge", "jaune", "vert", "nuit"]) {
      const o = blinkOffset(faceSalt(id));
      expect(o).toBeGreaterThanOrEqual(0);
      expect(o + BLINK_BEATS).toBeLessThanOrEqual(4);
    }
  });

  it("ouvre la bouche sur le temps, davantage quand l'invité bouge", () => {
    expect(faceAnim(2.01, 0, 1).mouth).toBeGreaterThan(faceAnim(2.01, 0, 0).mouth);
    expect(faceAnim(2.01, 0, 0.5).mouth).toBeGreaterThan(faceAnim(2.8, 0, 0.5).mouth);
    for (let b = 0; b < 8; b += 0.05) {
      const f = faceAnim(b, 3, 1);
      expect(f.mouth).toBeGreaterThan(0.8);
      expect(f.mouth).toBeLessThan(1.45);
    }
  });

  it("deux persos ne clignent pas en même temps", () => {
    expect(blinkOffset(faceSalt("rouge"))).not.toBeCloseTo(blinkOffset(faceSalt("jaune")), 1);
  });
});
