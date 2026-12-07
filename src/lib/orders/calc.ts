/**
 * Règles de calcul des commandes — fonctions pures, testées automatiquement.
 * Vente, montant convenu, encaissement et bénéfice sont des notions distinctes.
 */

export type Activity = "DEV_WEB" | "DEV_MOBILE" | "MARKETING" | "VENTE_PRODUIT" | "COMMISSION" | "AUTRE";
export type OrderStatus = "DEVIS" | "EN_ATTENTE" | "EN_COURS" | "EN_PAUSE" | "TERMINEE" | "ANNULEE";
export type StepStatus = "A_FAIRE" | "EN_COURS" | "TERMINEE" | "BLOQUEE";
export type PaymentStatus = "NON_PAYE" | "PARTIEL" | "PAYE";

export const ACTIVITY_LABELS: Record<Activity, string> = {
  DEV_WEB: "Développement web",
  DEV_MOBILE: "Développement mobile",
  MARKETING: "Marketing digital",
  VENTE_PRODUIT: "Vente de produits",
  COMMISSION: "Commission de mise en relation",
  AUTRE: "Autre",
};

export const ACTIVITIES = Object.keys(ACTIVITY_LABELS) as Activity[];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  DEVIS: "Prospect / devis",
  EN_ATTENTE: "En attente",
  EN_COURS: "En cours",
  EN_PAUSE: "En pause",
  TERMINEE: "Terminée / livrée",
  ANNULEE: "Annulée",
};

export const STEP_STATUS_LABELS: Record<StepStatus, string> = {
  A_FAIRE: "À faire",
  EN_COURS: "En cours",
  TERMINEE: "Terminée",
  BLOQUEE: "Bloquée",
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  NON_PAYE: "Non payé",
  PARTIEL: "Partiellement payé",
  PAYE: "Payé",
};

type LinkedTx = { direction: "IN" | "OUT"; amount: number };

/** Encaissé net sur une commande : paiements reçus − remboursements (les annulations se compensent). */
export function netPaid(payments: LinkedTx[]): number {
  return payments.reduce((s, t) => s + (t.direction === "IN" ? t.amount : -t.amount), 0);
}

/** Réellement dépensé sur une ligne de charge : sorties rattachées (les annulations se compensent). */
export function netSpent(expenses: LinkedTx[]): number {
  return expenses.reduce((s, t) => s + (t.direction === "OUT" ? t.amount : -t.amount), 0);
}

export type OrderMoney = {
  agreed: number;
  paid: number;
  /** Reste à recevoir (jamais négatif). */
  remaining: number;
  /** Trop-perçu à rembourser (jamais négatif). */
  overpaid: number;
  status: PaymentStatus;
};

/** Une commande annulée ou au stade de devis ne crée pas de créance. */
export function orderMoney(agreed: number, paid: number, orderStatus: OrderStatus): OrderMoney {
  const owes = orderStatus !== "ANNULEE" && orderStatus !== "DEVIS";
  const due = owes ? agreed : 0;
  const status: PaymentStatus = paid <= 0 ? "NON_PAYE" : paid >= agreed && agreed > 0 ? "PAYE" : "PARTIEL";
  return {
    agreed,
    paid,
    remaining: Math.max(due - paid, 0),
    overpaid: Math.max(paid - due, 0),
    status,
  };
}

export type ChargeLine = { planned: number; actual: number };

export type ChargesSummary = {
  planned: number;
  actual: number;
  /** Écart = réel − prévu (positif = dépassement). */
  variance: number;
  /** Écart en % du prévu ; null si rien n'était prévu. */
  variancePct: number | null;
  overBudget: boolean;
};

export function summarizeCharges(lines: ChargeLine[]): ChargesSummary {
  const planned = lines.reduce((s, l) => s + l.planned, 0);
  const actual = lines.reduce((s, l) => s + l.actual, 0);
  const variance = actual - planned;
  return {
    planned,
    actual,
    variance,
    variancePct: planned > 0 ? Math.round((variance / planned) * 100) : null,
    overBudget: variance > 0,
  };
}

export function lineOverBudget(line: ChargeLine): boolean {
  return line.actual > line.planned;
}

export type Margins = {
  /** Vision activité : montant convenu − charges prévues. */
  plannedMargin: number;
  /** Vision activité : montant convenu − charges réellement payées. */
  actualMargin: number;
  /** Vision trésorerie : encaissé − charges réellement payées. */
  cashMargin: number;
};

export function margins(agreed: number, paid: number, charges: ChargesSummary): Margins {
  return {
    plannedMargin: agreed - charges.planned,
    actualMargin: agreed - charges.actual,
    cashMargin: paid - charges.actual,
  };
}

/** Taux de progression = étapes terminées ÷ étapes × 100 ; null sans étape. */
export function progress(steps: { status: StepStatus }[]): number | null {
  if (steps.length === 0) return null;
  return Math.round((steps.filter((s) => s.status === "TERMINEE").length / steps.length) * 100);
}

/** Étape en retard : échéance dépassée et non terminée. */
export function stepLate(step: { status: StepStatus; dueDate: string | null }, today: string): boolean {
  return step.status !== "TERMINEE" && step.dueDate !== null && step.dueDate < today;
}

export function isOpenStatus(status: OrderStatus): boolean {
  return status === "EN_ATTENTE" || status === "EN_COURS" || status === "EN_PAUSE";
}

/** Livraison en retard : date de livraison prévue dépassée et commande non terminée ni annulée. */
export function deliveryLate(order: { status: OrderStatus; dueDate: string | null }, today: string): boolean {
  return isOpenStatus(order.status) && order.dueDate !== null && order.dueDate < today;
}

/** Paiement en retard : reste à recevoir et échéance de paiement dépassée. */
export function paymentLate(money: OrderMoney, paymentDueDate: string | null, today: string): boolean {
  return money.remaining > 0 && paymentDueDate !== null && paymentDueDate < today;
}
