import { describe, expect, it } from "vitest";
import { beatPulse, validBpm } from "./sdkPlayer";

describe("lumières au tempo (lecteur SDK)", () => {
  it("pulse sur chaque temps au BPM du titre", () => {
    const bpm = 120; // un temps toutes les 0,5 s
    expect(beatPulse(0, bpm)).toBeCloseTo(0.8); // premier temps accentué
    expect(beatPulse(0.5, bpm)).toBeCloseTo(0.2 + 0.6 * 0.7); // temps suivant
    expect(beatPulse(0.45, bpm)).toBeLessThan(0.3); // juste avant le temps : creux
    expect(beatPulse(2.0, bpm)).toBeCloseTo(0.8); // 4 temps plus tard : accent
  });

  it("reste entre 0,2 et 0,8", () => {
    for (let t = 0; t < 10; t += 0.037) {
      const v = beatPulse(t, 128);
      expect(v).toBeGreaterThanOrEqual(0.2);
      expect(v).toBeLessThanOrEqual(0.8 + 1e-9);
    }
  });

  it("rejette les BPM absurdes", () => {
    expect(validBpm(0)).toBeNull();
    expect(validBpm(null)).toBeNull();
    expect(validBpm(300)).toBeNull();
    expect(validBpm(124.5)).toBe(124.5);
  });
});
