import { brand, purple, tertiary } from "@/design/tokens";
import type { SpaceCard } from "./types";

/** Couleurs proposées pour les cartes Titre et Mot (palette des Deezy). */
export const CARD_COLORS = [
  purple[700],
  tertiary.pink,
  brand.orange,
  brand.acid,
  brand.teal,
  tertiary.blue,
  tertiary.red,
  purple[900],
] as const;

function hashOf(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return h;
}

/** Couleur d'une carte : celle choisie, sinon une couleur stable tirée de son identifiant. */
export function cardColor(card: Pick<SpaceCard, "id" | "color">): string {
  return card.color ?? CARD_COLORS[hashOf(card.id) % CARD_COLORS.length]!;
}

export function nextColor(current: string): string {
  const i = CARD_COLORS.findIndex((c) => c.toLowerCase() === current.toLowerCase());
  return CARD_COLORS[(i + 1) % CARD_COLORS.length]!;
}

/** Vrai si le texte doit être sombre pour rester lisible sur cette couleur. */
export function isLight(hex: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return false;
  const n = parseInt(m[1]!, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 > 0.6;
}

/** Pose ou retire ma réaction, sans attendre le serveur. */
export function withReaction(card: SpaceCard, emoji: string): SpaceCard {
  const current = card.reactions.find((r) => r.emoji === emoji);
  if (current?.mine) {
    return {
      ...card,
      reactions: card.reactions
        .map((r) => (r.emoji === emoji ? { ...r, count: r.count - 1, mine: false } : r))
        .filter((r) => r.count > 0),
    };
  }
  if (current) {
    return {
      ...card,
      reactions: card.reactions.map((r) =>
        r.emoji === emoji ? { ...r, count: r.count + 1, mine: true } : r,
      ),
    };
  }
  return { ...card, reactions: [...card.reactions, { emoji, count: 1, mine: true }] };
}

export type LayerKey = "photo" | "track" | "word";

/** Le mot d'un moment : celui de l'auteur, sinon la réplique de Deezy à cet instant. */
export function wordOf(card: SpaceCard): { text: string; by: string } | null {
  if (card.kind === "quote") return card.text ? { text: card.text, by: card.authorName } : null;
  if (card.caption) return { text: card.caption, by: card.authorName };
  if (card.djLine) return { text: card.djLine, by: "Deezy" };
  return null;
}

/** Les cartes empilées d'un moment, de l'arrière vers l'avant. */
export function layersOf(card: SpaceCard): LayerKey[] {
  const word: LayerKey[] = wordOf(card) ? ["word"] : [];
  const track: LayerKey[] = card.track ? ["track"] : [];
  if (card.kind === "photo") return [...track, ...word, "photo"];
  if (card.kind === "track") return [...word, "track"];
  return [...track, "word"];
}

/** Espace insécable avant « ? ! : ; » : la ponctuation ne passe jamais seule à la ligne. */
export function typo(text: string): string {
  return text.replace(/ ([?!:;»])/g, "\u00a0$1").replace(/« /g, "«\u00a0");
}

/** Recherche sans accents ni majuscules. */
export function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}
