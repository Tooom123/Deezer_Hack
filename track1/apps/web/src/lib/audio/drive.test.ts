import { describe, expect, it } from "vitest";
import { driveMix } from "./drive";

const base = { enabled: true, mode: "party", energies: [0.5, 0.5], u: 40 };

describe("driveMix", () => {
  it("rend le mix d'origine quand le mode est coupé, hors soirée ou sans capteur", () => {
    expect(driveMix({ ...base, enabled: false })).toBeNull();
    expect(driveMix({ ...base, mode: "blindtest" })).toBeNull();
    expect(driveMix({ ...base, energies: [] })).toBeNull();
  });

  it("ne garde que le socle quand la salle est immobile", () => {
    const mix = driveMix({ ...base, energies: [0.02, 0.04], u: 5 })!;
    expect(mix.low).toBe(1);
    expect(mix.mid).toBeLessThan(0.25);
    expect(mix.high).toBeLessThan(0.1);
    expect(mix.lift).toBeLessThan(0.9);
  });

  it("ouvre le corps avant l'éclat quand le mouvement monte", () => {
    const mix = driveMix({ ...base, energies: [0.35, 0.35], u: 20 })!;
    expect(mix.mid).toBeGreaterThan(0.8);
    expect(mix.high).toBeLessThan(0.3);
  });

  it("libère le mix complet à l'unisson", () => {
    const mix = driveMix({ ...base, energies: [0.8, 0.75], u: 90 })!;
    expect(mix.mid).toBeCloseTo(1);
    expect(mix.high).toBeCloseTo(1);
    expect(mix.lift).toBeCloseTo(1);
  });

  it("grandit avec l'énergie, sans jamais dépasser le mix d'origine", () => {
    let prev = 0;
    for (let e = 0; e <= 1.001; e += 0.05) {
      const mix = driveMix({ ...base, energies: [e], u: 100 * e })!;
      const total = mix.mid + mix.high + mix.lift;
      expect(total).toBeGreaterThanOrEqual(prev - 1e-9);
      expect(Math.max(mix.low, mix.mid, mix.high, mix.lift)).toBeLessThanOrEqual(1);
      prev = total;
    }
  });
});
