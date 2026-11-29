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

describe("continuité (pas de saut à la boucle ni au changement de pas)", () => {
  it("danceOffset et danceLife ne sautent jamais d'une image à l'autre", async () => {
    const { danceLife } = await import("./danceLife");
    const { dancePose } = await import("./dances");
    const dt = 1 / 120; // une image à 60 i/s pour 120 BPM
    for (const salt of [0, 1, 3]) {
      let o = danceOffset(0, salt, false, 0.7);
      let l = danceLife(0, salt, false, 0.7);
      let p = dancePose("moonwalk", 0, 0.9);
      for (let b = dt; b < 64; b += dt) {
        const o2 = danceOffset(b, salt, false, 0.7);
        const l2 = danceLife(b, salt, false, 0.7);
        const p2 = dancePose("moonwalk", b, 0.9);
        expect(Math.abs(o2.x - o.x) + Math.abs(o2.z - o.z)).toBeLessThan(0.03);
        expect(Math.abs(o2.rz - o.rz)).toBeLessThan(0.03);
        expect(Math.abs(l2.sy - l.sy)).toBeLessThan(0.03);
        expect(Math.abs(p2.joints.tete![0] - p.joints.tete![0])).toBeLessThan(0.06);
        o = o2;
        l = l2;
        p = p2;
      }
    }
  });
});
