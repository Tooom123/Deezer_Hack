import { describe, expect, it } from "vitest";
import { BRUME_CLIP_BEATS, brumeClipTime } from "./brumeTempo";

describe("Brume sur le tempo", () => {
  const dur = 4; // la boucle du GLB : 4 s, points bas à 0,5 / 1,5 / 2,5 / 3,5 s
  it("le point bas du rebond tombe sur chaque temps", () => {
    for (let beat = 0; beat < 12; beat++) {
      expect((brumeClipTime(beat, dur) % 1).toFixed(3)).toBe("0.500");
    }
  });
  it("une boucle = une mesure de 4 temps, quel que soit le BPM", () => {
    expect(BRUME_CLIP_BEATS).toBe(4);
    expect(brumeClipTime(0, dur)).toBeCloseTo(brumeClipTime(4, dur));
    expect(brumeClipTime(1.25, dur) - brumeClipTime(1, dur)).toBeCloseTo(0.25);
  });
  it("reste dans la boucle, même avec des temps négatifs (décalage de phase)", () => {
    for (const b of [-3.7, -0.2, 0, 2.9, 1001.3]) {
      const t = brumeClipTime(b, dur);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThan(dur);
    }
  });
});
