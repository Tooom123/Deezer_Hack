import { describe, expect, it } from "vitest";
import { isCompleteCode, sanitizeCode } from "./partyCode";

describe("code de soirée", () => {
  it.each([
    ["1234", "1234"],
    ["12 34", "1234"],
    ["Code : 4821", "4821"],
    [" 0042\n", "0042"],
    ["123456", "1234"],
    ["ab12", "12"],
    ["https://deezy.example/join/7310?x=1", "7310"],
    ["", ""],
  ])("« %s » → « %s »", (raw, expected) => {
    expect(sanitizeCode(raw)).toBe(expected);
  });

  it("n'accepte que 4 chiffres", () => {
    expect(isCompleteCode("1234")).toBe(true);
    expect(isCompleteCode("123")).toBe(false);
    expect(isCompleteCode("12a4")).toBe(false);
  });
});
