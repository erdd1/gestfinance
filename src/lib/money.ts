/** Montants : entiers FCFA (XAF), sans décimales. */

export const MAX_AMOUNT = 1_000_000_000;

/** Formate 1250000 en « 1 250 000 FCFA » (espaces insécables). */
export function formatFCFA(amount: number): string {
  const sign = amount < 0 ? "−" : "";
  const digits = Math.abs(Math.trunc(amount))
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${sign}${digits} FCFA`;
}

/**
 * Lit un montant saisi par l'utilisateur (« 1 250 000 », « 1.250.000 », « 1250000 »).
 * Retourne null si la saisie n'est pas un entier valide strictement positif et ≤ MAX_AMOUNT.
 */
export function parseAmount(input: unknown): number | null {
  if (typeof input !== "string" && typeof input !== "number") return null;
  const raw = String(input).trim().replace(/[\s  .]/g, "").replace(/fcfa$/i, "");
  if (!/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0 || value > MAX_AMOUNT) return null;
  return value;
}

/** Variation en pourcentage entre deux valeurs ; null si la base est 0. */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / Math.abs(previous)) * 100);
}
