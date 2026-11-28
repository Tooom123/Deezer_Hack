import { describe, expect, it } from "vitest";
import { beatAt, nextBeatTs } from "./beatclock";

const grid = { startTs: 10_000, firstBeat: 0.25, beatPeriod: 0.5 };

describe("beatAt", () => {
  it("donne la phase 0 sur le premier temps", () => {
    const s = beatAt(grid, 10_250);
    expect(s.beats).toBeCloseTo(0);
    expect(s.phase).toBeCloseTo(0);
    expect(s.pulse).toBeCloseTo(1);
  });
  it("compte les temps et les mesures", () => {
    const s = beatAt(grid, 10_250 + 5 * 500 + 125);
    expect(Math.floor(s.beats)).toBe(5);
    expect(s.phase).toBeCloseTo(0.25);
    expect(s.beatInBar).toBe(1);
    expect(s.bar).toBe(1);
  });
  it("reste défini avant le premier temps", () => {
    const s = beatAt(grid, 10_000);
    expect(s.phase).toBeGreaterThanOrEqual(0);
    expect(s.beatInBar).toBeGreaterThanOrEqual(0);
  });
});

describe("nextBeatTs", () => {
  it("s'aligne sur le prochain multiple de 4 temps", () => {
    const ts = nextBeatTs(grid, 10_250 + 5 * 500 + 10, 4);
    expect(ts).toBeCloseTo(10_250 + 8 * 500);
  });
});
