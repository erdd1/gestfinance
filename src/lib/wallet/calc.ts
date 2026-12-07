/**
 * Règles de calcul du Wallet — fonctions pures, sans base de données, testées automatiquement.
 * Le backend s'appuie uniquement sur ces fonctions pour que tous les écrans affichent les mêmes chiffres.
 */

export type Direction = "IN" | "OUT";
export type Kind = "OPENING" | "NORMAL" | "REVERSAL";
export type Group =
  | "OUVERTURE"
  | "REVENU_PRO"
  | "SALAIRE"
  | "AUTRE_REVENU"
  | "DEPENSE_PRO"
  | "RETRAIT_PERSO"
  | "AUTRE_SORTIE";

export type TxLike = {
  direction: Direction;
  amount: number;
  kind: Kind;
  group: Group;
};

export const GROUP_LABELS: Record<Group, string> = {
  OUVERTURE: "Solde d'ouverture",
  REVENU_PRO: "Revenus du business",
  SALAIRE: "Salaire",
  AUTRE_REVENU: "Autres revenus",
  DEPENSE_PRO: "Dépenses professionnelles",
  RETRAIT_PERSO: "Dépenses personnelles / retraits",
  AUTRE_SORTIE: "Autres sorties",
};

export const IN_GROUPS: Group[] = ["REVENU_PRO", "SALAIRE", "AUTRE_REVENU"];
export const OUT_GROUPS: Group[] = ["DEPENSE_PRO", "RETRAIT_PERSO", "AUTRE_SORTIE"];

export function groupDirection(group: Group): Direction {
  return OUT_GROUPS.includes(group) ? "OUT" : "IN";
}

/** Solde Wallet = solde d'ouverture + entrées − sorties (les annulations se compensent d'elles-mêmes). */
export function walletBalance(txs: Pick<TxLike, "direction" | "amount">[]): number {
  let balance = 0;
  for (const t of txs) balance += t.direction === "IN" ? t.amount : -t.amount;
  return balance;
}

export type GroupTotals = Record<Group, number>;

/**
 * Total par groupe. Une opération compte en positif si son sens est le sens naturel du groupe,
 * en négatif sinon : une annulation (sens inverse, même catégorie) ramène le total à 0, et un
 * remboursement client (sortie classée en revenus du business) réduit les revenus du business.
 */
export function totalsByGroup(txs: TxLike[]): GroupTotals {
  const totals: GroupTotals = {
    OUVERTURE: 0,
    REVENU_PRO: 0,
    SALAIRE: 0,
    AUTRE_REVENU: 0,
    DEPENSE_PRO: 0,
    RETRAIT_PERSO: 0,
    AUTRE_SORTIE: 0,
  };
  for (const t of txs) totals[t.group] += t.direction === groupDirection(t.group) ? t.amount : -t.amount;
  return totals;
}

export type PeriodSummary = {
  totals: GroupTotals;
  /** Entrées hors solde d'ouverture. */
  totalIn: number;
  totalOut: number;
  /** Entrées − sorties de la période (hors ouverture). */
  netCashFlow: number;
  /** Résultat estimé du business, vision trésorerie, avant impôts : revenus pro − dépenses pro. */
  businessResult: number;
};

export function summarize(txs: TxLike[]): PeriodSummary {
  const totals = totalsByGroup(txs);
  const totalIn = IN_GROUPS.reduce((s, g) => s + totals[g], 0);
  const totalOut = OUT_GROUPS.reduce((s, g) => s + totals[g], 0);
  return {
    totals,
    totalIn,
    totalOut,
    netCashFlow: totalIn - totalOut,
    businessResult: totals.REVENU_PRO - totals.DEPENSE_PRO,
  };
}
