import { describe, expect, it } from "vitest";
import { splitArtists } from "./dictation";

describe("splitArtists", () => {
  it("découpe une liste dictée en français", () => {
    expect(splitArtists("J'aime Angèle, Daft Punk et Anitta")).toEqual([
      "Angèle",
      "Daft Punk",
      "Anitta",
    ]);
  });
  it("découpe une liste dictée en portugais", () => {
    expect(splitArtists("Eu gosto de Ludmilla e Jorge Ben Jor")).toEqual([
      "Ludmilla",
      "Jorge Ben Jor",
    ]);
  });
  it("garde les noms qui contiennent « and » au milieu d'un mot", () => {
    expect(splitArtists("Brandy")).toEqual(["Brandy"]);
  });
});
