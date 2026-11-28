import { describe, expect, it } from "vitest";
import { cardColor, CARD_COLORS, fold, isLight, layersOf, nextColor, withReaction } from "./logic";
import type { SpaceCard } from "./types";

const card = (over: Partial<SpaceCard> = {}): SpaceCard => ({
  id: "c1",
  nightId: "4821-abc",
  kind: "photo",
  authorId: "dz1",
  authorName: "Inès",
  createdAt: 0,
  color: null,
  photoUrl: "/api/media/photos/x.jpg",
  track: null,
  prompted: false,
  late: false,
  stickers: [],
  reactions: [],
  ...over,
});

describe("withReaction", () => {
  it("pose, cumule puis retire ma réaction", () => {
    const one = withReaction(card(), "🔥");
    expect(one.reactions).toEqual([{ emoji: "🔥", count: 1, mine: true }]);

    const others = card({ reactions: [{ emoji: "🔥", count: 2, mine: false }] });
    expect(withReaction(others, "🔥").reactions).toEqual([{ emoji: "🔥", count: 3, mine: true }]);

    expect(withReaction(one, "🔥").reactions).toEqual([]);
    const mineAmongOthers = card({ reactions: [{ emoji: "🔥", count: 3, mine: true }] });
    expect(withReaction(mineAmongOthers, "🔥").reactions).toEqual([
      { emoji: "🔥", count: 2, mine: false },
    ]);
  });
});

describe("layersOf", () => {
  it("empile titre, mot puis photo pour un moment photo", () => {
    const track = { id: 1, title: "Alors on danse", artist: "Stromae" };
    expect(layersOf(card({ track, caption: "Le refrain" }))).toEqual(["track", "word", "photo"]);
    expect(layersOf(card({ track, djLine: "Ça monte !" }))).toEqual(["track", "word", "photo"]);
    expect(layersOf(card())).toEqual(["photo"]);
  });

  it("met le titre ou le mot devant pour les autres cartes", () => {
    const track = { id: 1, title: "Alors on danse", artist: "Stromae" };
    expect(layersOf(card({ kind: "track", photoUrl: null, track }))).toEqual(["track"]);
    expect(layersOf(card({ kind: "quote", photoUrl: null, text: "Quelle soirée" }))).toEqual([
      "word",
    ]);
  });
});

describe("couleurs des cartes", () => {
  it("garde la couleur choisie, sinon en tire une stable de la palette", () => {
    expect(cardColor({ id: "c1", color: "#FF673D" })).toBe("#FF673D");
    const auto = cardColor({ id: "c1", color: null });
    expect(CARD_COLORS).toContain(auto);
    expect(cardColor({ id: "c1", color: null })).toBe(auto);
  });

  it("fait défiler la palette et choisit un texte lisible", () => {
    expect(nextColor(CARD_COLORS[0])).toBe(CARD_COLORS[1]);
    expect(nextColor(CARD_COLORS[CARD_COLORS.length - 1]!)).toBe(CARD_COLORS[0]);
    expect(isLight("#FCFF60")).toBe(true);
    expect(isLight("#4E0193")).toBe(false);
  });
});

describe("fold", () => {
  it("ignore accents et majuscules", () => {
    expect(fold("Fête Électro")).toBe("fete electro");
  });
});
