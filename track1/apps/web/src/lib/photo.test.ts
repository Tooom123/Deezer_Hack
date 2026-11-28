import { describe, expect, it } from "vitest";
import { fitSize } from "./photo";

describe("fitSize", () => {
  it("réduit le plus grand côté à la limite en gardant les proportions", () => {
    expect(fitSize(4032, 3024, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitSize(3024, 4032, 1600)).toEqual({ width: 1200, height: 1600 });
  });

  it("n'agrandit jamais une petite image", () => {
    expect(fitSize(800, 600, 1600)).toEqual({ width: 800, height: 600 });
    expect(fitSize(0, 0, 1600)).toEqual({ width: 0, height: 0 });
  });
});
