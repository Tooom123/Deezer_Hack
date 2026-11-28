/** Code de soirée : 4 chiffres (affiché sur la Scène, tapé ou collé sur le téléphone). */
export const CODE_LENGTH = 4;

/**
 * Nettoie une saisie ou un collage : garde uniquement les chiffres, au plus 4.
 * Tolère ce qu'on colle en vrai : « 1234 », « 12 34 », « Code : 1234 », un lien
 * « https://…/join/1234 ».
 */
export function sanitizeCode(raw: string): string {
  const fromLink = /\/join\/(\d{4})(?:\b|$)/.exec(raw);
  if (fromLink) return fromLink[1]!;
  return raw.replace(/\D/g, "").slice(0, CODE_LENGTH);
}

export function isCompleteCode(code: string): boolean {
  return new RegExp(`^\\d{${CODE_LENGTH}}$`).test(code);
}
