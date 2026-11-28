import { describe, expect, it } from "vitest";
import { choreograph, phaseOffset } from "./choreo";

const base = { beats: 9.3, bar: 2, energy: 0.7, dropped: false, moves: { sway: 1 } };

describe("choreograph", () => {
  it("à l'unisson, tous les Deezy ont exactement la même pose", () => {
    const a = choreograph({ ...base, u: 85, sync: 0.2, salt: 0 });
    const b = choreograph({ ...base, u: 85, sync: 0.9, salt: 5, moves: { jump: 1 } });
    expect(a.together).toBe(true);
    expect(a.move).toBe(b.move);
    expect(a.pose).toEqual(b.pose);
  });
  it("sous le seuil, chacun danse à sa manière", () => {
    const a = choreograph({ ...base, u: 30, sync: 0.1, salt: 1, moves: { jump: 1 } });
    const b = choreograph({ ...base, u: 30, sync: 0.1, salt: 2, moves: { sway: 1 } });
    expect(a.move).not.toBe(b.move);
  });
  it("le décalage de phase diminue quand l'invité est synchro", () => {
    expect(Math.abs(phaseOffset(1, 3))).toBe(0);
    expect(Math.abs(phaseOffset(0.2, 3))).toBeGreaterThan(Math.abs(phaseOffset(0.8, 3)));
  });
  it("un invité qui décroche s'assoit", () => {
    expect(choreograph({ ...base, u: 90, sync: 0.9, salt: 0, dropped: true }).move).toBe("sit");
  });
});
