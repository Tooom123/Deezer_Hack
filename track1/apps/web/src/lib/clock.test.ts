import { describe, expect, it } from "vitest";
import { estimateOffset, type PingSample } from "./clock";

function ping(offset: number, up: number, down: number, t0: number): PingSample {
  const t1 = t0 + up + offset;
  const t2 = t1 + 0.3;
  const t3 = t2 - offset + down;
  return { t0, t1, t2, t3 };
}

describe("estimateOffset", () => {
  it("retrouve le décalage exact avec des trajets symétriques", () => {
    const est = estimateOffset(
      Array.from({ length: 8 }, (_, i) => ping(1234, 20, 20, 1000 + i * 50)),
    );
    expect(est.offsetMs).toBeCloseTo(1234, 2);
    expect(est.rttMs).toBeCloseTo(40, 2);
  });
  it("ignore les pings retardés en gardant les 4 plus courts", () => {
    const jitter = [0, 600, 0, 250, 0, 400, 0, 180];
    const est = estimateOffset(jitter.map((j, i) => ping(-500, 15 + j, 15, 2000 + i * 100)));
    expect(Math.abs(est.offsetMs + 500)).toBeLessThan(1);
  });
  it("refuse une liste vide", () => {
    expect(() => estimateOffset([])).toThrow();
  });
});
