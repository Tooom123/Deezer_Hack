/** Emojis proposés dans la feuille de stickers, avec leurs mots de recherche. */

/** La roue de réactions sous un moment (le cœur est au centre). */
export const QUICK_REACTIONS = ["🥰", "🥵", "❤️", "💯", "🔥", "😂", "🪩", "👏", "😮"] as const;

export const EMOJIS: readonly (readonly [emoji: string, keywords: string])[] = [
  ["❤️", "coeur amour rouge"],
  ["💜", "coeur violet deezy"],
  ["🔥", "feu chaud flamme"],
  ["💯", "cent parfait"],
  ["🥰", "amour sourire coeurs"],
  ["😍", "amour yeux coeurs"],
  ["🥵", "chaud"],
  ["😂", "rire larmes mdr"],
  ["🤣", "rire mdr"],
  ["😭", "pleure larmes"],
  ["😮", "surprise waouh"],
  ["🤯", "explose choc"],
  ["😎", "lunettes cool"],
  ["🥳", "fete anniversaire"],
  ["🤩", "etoiles yeux"],
  ["🥹", "emu"],
  ["😇", "ange"],
  ["😈", "diable"],
  ["🤪", "fou"],
  ["😜", "clin langue"],
  ["😴", "dort fatigue"],
  ["🫠", "fond chaud"],
  ["🤫", "chut secret"],
  ["🫡", "salut respect"],
  ["🫶", "coeur mains"],
  ["👏", "bravo applaudir"],
  ["🙌", "mains bravo"],
  ["🤝", "accord poignee"],
  ["👍", "pouce oui"],
  ["👎", "pouce non"],
  ["🤘", "rock"],
  ["✌️", "paix victoire"],
  ["🤞", "doigts croises chance"],
  ["💪", "muscle fort"],
  ["🙏", "merci priere"],
  ["👀", "yeux regarde"],
  ["💋", "bisou"],
  ["💃", "danse danseuse"],
  ["🕺", "danse danseur"],
  ["🪩", "boule disco"],
  ["🎉", "fete confettis"],
  ["🎊", "fete cotillons"],
  ["✨", "etoiles brillant"],
  ["⭐", "etoile"],
  ["🌙", "lune nuit"],
  ["🎵", "note musique"],
  ["🎶", "notes musique"],
  ["🎤", "micro chanter"],
  ["🎧", "casque ecouter"],
  ["🥁", "batterie"],
  ["🎸", "guitare"],
  ["🎹", "piano clavier"],
  ["🎷", "saxo"],
  ["📸", "photo appareil"],
  ["🍾", "champagne"],
  ["🥂", "trinquer verres"],
  ["🍻", "bieres"],
  ["🍹", "cocktail"],
  ["🍕", "pizza"],
  ["🍔", "burger"],
  ["🍟", "frites"],
  ["🍦", "glace"],
  ["🎂", "gateau anniversaire"],
  ["👑", "couronne"],
  ["🏆", "trophee gagne"],
  ["🥇", "medaille premier"],
  ["💎", "diamant"],
  ["🚀", "fusee"],
  ["⚡", "eclair energie"],
  ["🌈", "arc en ciel"],
  ["🌴", "palmier"],
  ["🌵", "cactus"],
  ["🐶", "chien"],
  ["🐱", "chat"],
  ["👽", "alien"],
  ["👻", "fantome"],
  ["🤖", "robot"],
  ["💀", "mort crane"],
  ["🙈", "singe cache"],
  ["💖", "coeur brillant"],
  ["💔", "coeur brise"],
  ["🤍", "coeur blanc"],
  ["🖤", "coeur noir"],
  ["💛", "coeur jaune"],
  ["💚", "coeur vert"],
  ["💙", "coeur bleu"],
  ["🧡", "coeur orange"],
  ["🎁", "cadeau"],
  ["🌍", "terre monde"],
  ["💡", "idee ampoule"],
];

const RECENT_KEY = "deezy.stickers.recent";
const DEFAULT_RECENTS = ["❤️", "🔥", "💯", "🥰", "🪩", "😂", "👏", "💜", "✨", "🎉"];

export function recentStickers(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    const saved = raw ? (JSON.parse(raw) as unknown) : null;
    const list = Array.isArray(saved)
      ? saved.filter((v): v is string => typeof v === "string")
      : [];
    return [...list, ...DEFAULT_RECENTS.filter((e) => !list.includes(e))].slice(0, 20);
  } catch {
    return DEFAULT_RECENTS;
  }
}

export function rememberSticker(value: string): void {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY);
    const saved = raw ? (JSON.parse(raw) as unknown) : null;
    const list = Array.isArray(saved)
      ? saved.filter((v): v is string => typeof v === "string")
      : [];
    const next = [value, ...list.filter((v) => v !== value)].slice(0, 20);
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    /* stockage indisponible */
  }
}
