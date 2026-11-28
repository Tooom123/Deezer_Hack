import { describe, expect, it } from "vitest";
import { countdown, namesLabel, timeAgo } from "./timeAgo";

const NOW = Date.UTC(2026, 10, 28, 22, 0, 0);
const ago = (ms: number) => timeAgo(NOW - ms, NOW);

describe("timeAgo", () => {
  it("parle en minutes, heures puis jours", () => {
    expect(ago(10_000)).toBe("à l'instant");
    expect(ago(8 * 60_000)).toBe("il y a 8 min");
    expect(ago(59 * 60_000)).toBe("il y a 59 min");
    expect(ago(3 * 3_600_000)).toBe("il y a 3 h");
    expect(ago(2 * 86_400_000)).toBe("il y a 2 j");
  });

  it("donne la date au-delà d'une semaine, et ne va jamais dans le futur", () => {
    expect(ago(20 * 86_400_000)).toMatch(/8 nov/);
    expect(timeAgo(NOW + 60_000, NOW)).toBe("à l'instant");
  });
});

describe("countdown", () => {
  it("affiche minutes et secondes", () => {
    expect(countdown(60_000)).toBe("1:00");
    expect(countdown(41_200)).toBe("0:42");
    expect(countdown(-500)).toBe("0:00");
  });
});

describe("namesLabel", () => {
  it("résume les prénoms au-delà de deux", () => {
    expect(namesLabel(["Inès"])).toBe("Inès");
    expect(namesLabel(["Inès", "Lucas"])).toBe("Inès, Lucas");
    expect(namesLabel(["Inès", "Lucas", "Camila", "Yanis", "Léa"])).toBe("Inès, Lucas +3");
  });
});
