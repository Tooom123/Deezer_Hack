import { describe, expect, it } from "vitest";
import { danceLife, entrance } from "./danceLife";

describe("danceLife", () => {
  it("écrase le perso à l'atterrissage et l'étire en l'air", () => {
    const land = danceLife(4.001, 0, true, 1);
    const air = danceLife(4.5, 0, true, 1);
    expect(land.sy).toBeLessThan(0.92);
    expect(land.sx).toBeGreaterThan(1.03);
    expect(air.sy).toBeGreaterThan(1.03);
    expect(air.sx).toBeLessThan(1);
  });

  it("appuie plus fort sur le premier temps de la mesure", () => {
    expect(danceLife(8.001, 0, true, 1).sy).toBeLessThan(danceLife(9.001, 0, true, 1).sy);
    expect(danceLife(8.001, 0, true, 1).headNod).toBeGreaterThan(
      danceLife(9.001, 0, true, 1).headNod,
    );
  });

  it("prend de l'élan avant le premier temps, davantage quand la salle danse ensemble", () => {
    expect(danceLife(7.5, 0, true, 1).lift).toBeGreaterThan(danceLife(7.5, 0, false, 1).lift);
    expect(danceLife(5.5, 0, true, 1).lift).toBe(0);
  });

  it("reste dans des amplitudes lisibles sur toute une phrase", () => {
    for (let salt = 0; salt < 5; salt++) {
      for (let b = 0; b < 64; b += 0.05) {
        const l = danceLife(b, salt, salt % 2 === 0, 1);
        expect(l.sy).toBeGreaterThan(0.85);
        expect(l.sy).toBeLessThan(1.08);
        expect(Math.abs(l.leanX)).toBeLessThanOrEqual(0.13);
        expect(Math.abs(l.leanZ)).toBeLessThanOrEqual(0.13);
        expect(Math.abs(l.headYaw)).toBeLessThanOrEqual(0.38);
      }
    }
  });

  it("regarde devant quand tout le monde danse ensemble", () => {
    expect(danceLife(3.3, 2, true, 0.8).headYaw).toBe(0);
  });
});

describe("entrance", () => {
  it("fait tomber le perso puis le pose à sa taille", () => {
    expect(entrance(0).scale).toBe(0);
    expect(entrance(0.1).drop).toBeGreaterThan(1);
    expect(entrance(0.5).drop).toBe(0);
    expect(entrance(2)).toEqual({ scale: 1, drop: 0 });
  });
});
