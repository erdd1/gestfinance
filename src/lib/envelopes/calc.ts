/**
 * Règles de calcul des enveloppes, de la répartition, des objectifs et des budgets.
 * Fonctions pures, testées automatiquement.
 *
 * Rappel : les enveloppes sont une affectation INTERNE de l'argent du Wallet, pas de l'argent en plus.
 */

export type EnvelopeKind =
  | "FONCTIONNEMENT"
  | "ENGAGEMENTS"
  | "SECURITE"
  | "EPARGNE"
  | "REMUNERATION"
  | "REINVESTISSEMENT"
  | "IMPREVUS"
  | "AUTRE";

/** Enveloppes proposées, avec une explication en langage simple et un pourcentage de départ modifiable. */
export const DEFAULT_ENVELOPES: { kind: EnvelopeKind; name: string; description: string; percent: number }[] = [
  {
    kind: "ENGAGEMENTS",
    name: "Charges / engagements",
    description:
      "L'argent déjà promis : prestataires, achats nécessaires aux commandes en cours. Il est réservé en premier, avant toute autre répartition.",
    percent: 0,
  },
  {
    kind: "FONCTIONNEMENT",
    name: "Fonctionnement",
    description: "Les frais courants de l'activité : internet, transport, téléphone, petits achats.",
    percent: 25,
  },
  {
    kind: "SECURITE",
    name: "Sécurité",
    description: "Un matelas pour les mois creux : l'objectif courant est de couvrir 2 à 3 mois de charges.",
    percent: 10,
  },
  {
    kind: "EPARGNE",
    name: "Épargne",
    description: "L'argent mis de côté pour vos projets et objectifs ; on n'y touche pas pour le quotidien.",
    percent: 10,
  },
  {
    kind: "REMUNERATION",
    name: "Rémunération personnelle",
    description: "Ce que vous pouvez vous verser sans fragiliser l'activité.",
    percent: 35,
  },
  {
    kind: "REINVESTISSEMENT",
    name: "Réinvestissement",
    description: "Pour faire grandir l'activité : matériel, formation, publicité.",
    percent: 10,
  },
  {
    kind: "IMPREVUS",
    name: "Obligations / imprévus",
    description: "Impôts ou taxes éventuels, réparations, dépenses inattendues.",
    percent: 10,
  },
];

export const ADVICE_DISCLAIMER =
  "Proposition d'aide à la décision, inspirée de pratiques courantes de gestion (budget par enveloppes, réserves, " +
  "rémunération du propriétaire). Ce n'est pas un conseil comptable, fiscal ou financier certifié : adaptez les " +
  "pourcentages à votre situation.";

// ---------- Solde libre ----------

/** Montant disponible non affecté = solde Wallet − total des enveloppes. */
export function unallocated(walletBalance: number, envelopeBalances: number[]): number {
  return walletBalance - envelopeBalances.reduce((s, b) => s + b, 0);
}

// ---------- Réserve pour les charges d'une commande ----------

/**
 * Part d'un encaissement à réserver pour les charges encore à payer d'une commande.
 * Prorata : chaque encaissement couvre sa part des charges prévues (montant ÷ prix convenu).
 * Le dernier encaissement (commande soldée) réserve tout ce qui reste à payer.
 * Jamais plus que les charges restant à payer et non encore réservées, ni plus que le montant reçu.
 */
export function chargeReserve(input: {
  amount: number;
  agreed: number;
  paidAfter: number;
  plannedCharges: number;
  /** Charges prévues encore à payer (Σ max(prévu − réel, 0)). */
  unpaidCharges: number;
  /** Déjà réservé pour cette commande dans l'enveloppe « charges / engagements ». */
  alreadyReserved: number;
}): number {
  const toCover = Math.max(input.unpaidCharges - input.alreadyReserved, 0);
  if (toCover === 0 || input.amount <= 0) return 0;
  const fullyPaid = input.agreed > 0 && input.paidAfter >= input.agreed;
  const prorata = input.agreed > 0 ? Math.round((input.amount * input.plannedCharges) / input.agreed) : toCover;
  return Math.min(fullyPaid ? toCover : prorata, toCover, input.amount);
}

// ---------- Proposition de répartition ----------

export type Rule = { envelopeId: string; mode: "PERCENT" | "FIXED"; value: number; position: number };
export type ProposalLine = { envelopeId: string; amount: number; reason: string };

/**
 * Propose une répartition d'un montant reçu :
 * 1. la réserve pour charges éventuelle (enveloppe « charges / engagements ») ;
 * 2. puis les règles du profil, par ordre de priorité : un montant fixe est pris tel quel (dans la limite
 *    de ce qui reste) ; un pourcentage s'applique à la somme restant après la réserve.
 * Ce qui n'est pas réparti reste libre. Le total proposé ne dépasse jamais le montant reçu.
 */
export function proposeAllocation(input: {
  amount: number;
  rules: Rule[];
  reserve?: { envelopeId: string; amount: number } | null;
}): { lines: ProposalLine[]; free: number } {
  let remaining = Math.max(input.amount, 0);
  const lines = new Map<string, ProposalLine>();
  const add = (envelopeId: string, amount: number, reason: string) => {
    if (amount <= 0) return;
    const existing = lines.get(envelopeId);
    if (existing) {
      existing.amount += amount;
      existing.reason += ` + ${reason}`;
    } else lines.set(envelopeId, { envelopeId, amount, reason });
    remaining -= amount;
  };

  if (input.reserve && input.reserve.amount > 0) {
    add(input.reserve.envelopeId, Math.min(input.reserve.amount, remaining), "réserve pour les charges de la commande");
  }
  const base = remaining;
  for (const r of [...input.rules].sort((a, b) => a.position - b.position)) {
    if (remaining <= 0) break;
    if (r.mode === "FIXED") add(r.envelopeId, Math.min(r.value, remaining), `montant fixe`);
    else add(r.envelopeId, Math.min(Math.floor((base * r.value) / 100), remaining), `${r.value} %`);
  }
  return { lines: [...lines.values()], free: remaining };
}

/** Contrôle d'un profil : pourcentages entre 0 et 100, total des pourcentages ≤ 100. */
export function validateRules(rules: Pick<Rule, "mode" | "value">[]): string | null {
  for (const r of rules) {
    if (!Number.isSafeInteger(r.value) || r.value < 0) return "Chaque valeur doit être un entier positif.";
    if (r.mode === "PERCENT" && r.value > 100) return "Un pourcentage ne peut pas dépasser 100.";
  }
  const total = rules.filter((r) => r.mode === "PERCENT").reduce((s, r) => s + r.value, 0);
  if (total > 100) return `Le total des pourcentages fait ${total} % : il ne peut pas dépasser 100 %.`;
  return null;
}

// ---------- Objectifs ----------

export function goalProgress(target: number, saved: number) {
  return {
    saved,
    remaining: Math.max(target - saved, 0),
    percent: target > 0 ? Math.min(Math.round((saved / target) * 100), 100) : 0,
    reached: saved >= target && target > 0,
  };
}

// ---------- Budgets ----------

export type BudgetLevel = "OK" | "SEUIL" | "DEPASSE";

export function budgetStatus(input: { amount: number; consumed: number; alertPercent: number; carried?: number }) {
  const available = input.amount + Math.max(input.carried ?? 0, 0);
  const remaining = available - input.consumed;
  const percent = available > 0 ? Math.round((input.consumed / available) * 100) : input.consumed > 0 ? 100 : 0;
  const level: BudgetLevel = input.consumed > available ? "DEPASSE" : percent >= input.alertPercent ? "SEUIL" : "OK";
  return { available, consumed: input.consumed, remaining, overrun: Math.max(-remaining, 0), percent, level };
}

/** Dépense nette d'une catégorie de sortie : sorties − annulations (entrées). */
export function netExpense(txs: { direction: "IN" | "OUT"; amount: number }[]): number {
  return txs.reduce((s, t) => s + (t.direction === "OUT" ? t.amount : -t.amount), 0);
}
