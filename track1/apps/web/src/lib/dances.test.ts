import { describe, expect, it } from "vitest";
import { DANCE_BEATS, dancePose, type DanceId } from "./dances";

const IDS: DanceId[] = ["balance", "runningman", "twist", "charleston", "moonwalk"];
const flat = (id: DanceId, b: number) => {
  const p = dancePose(id, b);
  return [p.bodyX ?? 0, p.bodyY, p.bodyRy, p.bodyRz, ...Object.values(p.joints).flat()];
};

describe("chorégraphies des persos", () => {
  it("chaque danse se répète toutes les 4 temps (planches et 3D restent calées)", () => {
    for (const id of IDS) {
      for (const b of [0, 0.3, 1.7, 2.5]) {
        const a = flat(id, b);
        const c = flat(id, b + DANCE_BEATS);
        a.forEach((v, i) => expect(v).toBeCloseTo(c[i]!, 6));
      }
    }
  });
  it("cinq danses différentes", () => {
    const sig = IDS.map((id) => JSON.stringify(dancePose(id, 0.5).joints));
    expect(new Set(sig).size).toBe(IDS.length);
  });
  it("ça bouge vraiment : les articulations changent au fil de la mesure", () => {
    for (const id of IDS) {
      const a = flat(id, 0.5);
      const b = flat(id, 1.5);
      const diff = a.reduce((s, v, i) => s + Math.abs(v - (b[i] ?? 0)), 0);
      expect(diff).toBeGreaterThan(0.5);
    }
  });
  it("au repos (amplitude 0), pose neutre", () => {
    for (const id of IDS) {
      const p = dancePose(id, 1.3, 0);
      expect(Math.abs(p.bodyY) + Math.abs(p.bodyRy)).toBeLessThan(1e-9);
    }
  });
});
