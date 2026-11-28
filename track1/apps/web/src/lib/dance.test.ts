import { describe, expect, it } from "vitest";
import { MOVES, groupMove, pickMove, poseAt } from "./dance";

describe("dance", () => {
  it("chaque mouvement donne une pose finie à toute phase", () => {
    for (const m of [...MOVES, "sit" as const]) {
      for (let b = 0; b < 8; b += 0.13) {
        const p = poseAt(m, b, 0.8);
        for (const v of Object.values(p)) expect(Number.isFinite(v)).toBe(true);
      }
    }
  });
  it("le saut monte plus haut avec plus d'énergie", () => {
    expect(poseAt("jump", 0.5, 1).y).toBeGreaterThan(poseAt("jump", 0.5, 0.1).y);
  });
  it("le choix de mouvement est déterministe et respecte les poids", () => {
    const w = { jump: 1 };
    expect(pickMove(w, 3, 1)).toBe("jump");
    expect(pickMove({ sway: 0.5, bounce: 0.5 }, 5, 2)).toBe(
      pickMove({ sway: 0.5, bounce: 0.5 }, 5, 2),
    );
  });
  it("la chorégraphie de groupe est la même pour tous à une mesure donnée", () => {
    expect(groupMove(4)).toBe(groupMove(5));
  });
});
