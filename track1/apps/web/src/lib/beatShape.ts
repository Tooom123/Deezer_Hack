/**
 * Enveloppe d'un « coup » sur le temps, sans saut : montée très courte (8 % du temps) puis
 * retombée exponentielle. Remplace `exp(-frac * k)`, qui passait de 0 au maximum en une image
 * à chaque temps (le perso « sautait » : boucle qui accroche).
 */
export function hitEnvelope(frac: number, k: number, attack = 0.08): number {
  const f = ((frac % 1) + 1) % 1;
  if (f < attack) {
    const t = f / attack;
    return t * t * (3 - 2 * t);
  }
  return Math.exp(-(f - attack) * k);
}
