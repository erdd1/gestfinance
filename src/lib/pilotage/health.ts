/**
 * Indicateur de santé financière : stable / à surveiller / fragile.
 * Calcul volontairement simple et entièrement expliqué ; ce n'est pas un diagnostic comptable certifié.
 */
import type { Db } from "@/lib/db";
import { formatFCFA } from "@/lib/money";
import { addDays, todayIso } from "@/lib/periods";
import { getPeriodSummary } from "@/lib/wallet/service";
import { listOrders, receivables } from "@/lib/orders/service";
import { budgetReport, getAllocationOverview, orderReserve } from "@/lib/envelopes/service";

export type CheckLevel = "OK" | "ATTENTION" | "RISQUE";
export type HealthLevel = "STABLE" | "A_SURVEILLER" | "FRAGILE";

export type HealthInput = {
  /** Argent non réservé (Wallet − caisses). */
  free: number;
  wallet: number;
  /** Sorties moyennes par mois (90 derniers jours). */
  avgMonthlyOut: number;
  /** Charges de commandes prévues et pas encore payées. */
  unpaidCharges: number;
  /** Réservé pour ces charges dans les caisses. */
  reservedForCharges: number;
  overdueReceivables: number;
  avgMonthlyRevenue: number;
  budgetsOver: number;
  /** Résultat du business sur 90 jours. */
  recentResult: number;
  /** Revenus des 30 derniers jours et moyenne mensuelle des 60 jours précédents. */
  revenueLast30: number;
  revenuePrevMonthlyAvg: number;
};

export type HealthCheck = { label: string; level: CheckLevel; detail: string };

export const HEALTH_DISCLAIMER =
  "Indicateur indicatif calculé à partir de vos saisies ; ce n'est pas un diagnostic comptable ou financier certifié.";

export function healthIndicator(i: HealthInput): { level: HealthLevel; checks: HealthCheck[] } {
  const checks: HealthCheck[] = [];

  // 1. Trésorerie disponible
  if (i.free < 0) {
    checks.push({ label: "Argent non réservé", level: "RISQUE", detail: `Vous avez mis de côté plus que ce que contient le Wallet (${formatFCFA(-i.free)} de trop).` });
  } else if (i.avgMonthlyOut === 0 || i.free >= i.avgMonthlyOut) {
    checks.push({ label: "Argent non réservé", level: "OK", detail: `${formatFCFA(i.free)} non réservés : de quoi couvrir au moins un mois de dépenses habituelles (${formatFCFA(i.avgMonthlyOut)} par mois en moyenne).` });
  } else {
    const level: CheckLevel = i.free >= i.avgMonthlyOut / 2 ? "ATTENTION" : "RISQUE";
    checks.push({ label: "Argent non réservé", level, detail: `${formatFCFA(i.free)} non réservés pour ${formatFCFA(i.avgMonthlyOut)} de dépenses par mois en moyenne : moins d'un mois d'avance.` });
  }

  // 2. Charges à venir
  const toCover = Math.max(i.unpaidCharges - i.reservedForCharges, 0);
  if (i.unpaidCharges === 0) checks.push({ label: "Charges à venir", level: "OK", detail: "Aucune charge de commande en attente de paiement." });
  else if (toCover <= Math.max(i.free, 0)) {
    checks.push({ label: "Charges à venir", level: "OK", detail: `${formatFCFA(i.unpaidCharges)} à payer, couverts par l'argent mis de côté (${formatFCFA(i.reservedForCharges)}) et l'argent non réservé.` });
  } else {
    checks.push({ label: "Charges à venir", level: "RISQUE", detail: `${formatFCFA(i.unpaidCharges)} de charges à payer : il manque ${formatFCFA(toCover - Math.max(i.free, 0))}.` });
  }

  // 3. Créances échues
  if (i.overdueReceivables === 0) checks.push({ label: "Paiements clients en retard", level: "OK", detail: "Aucun paiement en retard." });
  else {
    const level: CheckLevel = i.avgMonthlyRevenue > 0 && i.overdueReceivables <= i.avgMonthlyRevenue / 2 ? "ATTENTION" : "RISQUE";
    checks.push({ label: "Paiements clients en retard", level, detail: `${formatFCFA(i.overdueReceivables)} échus non encaissés.` });
  }

  // 4. Budgets
  checks.push(
    i.budgetsOver === 0
      ? { label: "Budgets", level: "OK", detail: "Aucun budget dépassé ce mois-ci." }
      : { label: "Budgets", level: "ATTENTION", detail: `${i.budgetsOver} budget(s) dépassé(s) ce mois-ci.` },
  );

  // 5. Marge récente
  checks.push(
    i.recentResult > 0
      ? { label: "Bénéfice sur 3 mois", level: "OK", detail: `Le business a rapporté ${formatFCFA(i.recentResult)} de bénéfice sur 90 jours.` }
      : i.recentResult === 0
        ? { label: "Bénéfice sur 3 mois", level: "ATTENTION", detail: "Aucun bénéfice sur 90 jours." }
        : { label: "Bénéfice sur 3 mois", level: "RISQUE", detail: `Le business a perdu ${formatFCFA(-i.recentResult)} sur 90 jours.` },
  );

  // 6. Tendance des revenus
  if (i.revenuePrevMonthlyAvg === 0) {
    checks.push({ label: "Tendance des revenus", level: "OK", detail: "Pas encore assez d'historique pour comparer." });
  } else {
    const ratio = i.revenueLast30 / i.revenuePrevMonthlyAvg;
    const pct = Math.round((ratio - 1) * 100);
    const level: CheckLevel = ratio >= 0.8 ? "OK" : ratio >= 0.5 ? "ATTENTION" : "RISQUE";
    checks.push({ label: "Tendance des revenus", level, detail: `30 derniers jours : ${formatFCFA(i.revenueLast30)} (${pct >= 0 ? "+" : ""}${pct} % par rapport à la moyenne des 2 mois précédents).` });
  }

  const risks = checks.filter((c) => c.level === "RISQUE").length;
  const warnings = checks.filter((c) => c.level === "ATTENTION").length;
  const level: HealthLevel = risks >= 2 || i.free < 0 ? "FRAGILE" : risks === 1 || warnings >= 2 ? "A_SURVEILLER" : "STABLE";
  return { level, checks };
}

export const HEALTH_LABELS: Record<HealthLevel, string> = { STABLE: "Stable", A_SURVEILLER: "À surveiller", FRAGILE: "Fragile" };

/** Rassemble les données de l'indicateur. */
export async function getHealth(db: Db, userId: string, today = todayIso()) {
  const [overview, orders, budgets, last90, last30, prev60] = await Promise.all([
    getAllocationOverview(db, userId),
    listOrders(db, userId, {}, today),
    budgetReport(db, userId, today),
    getPeriodSummary(db, userId, addDays(today, -89), today),
    getPeriodSummary(db, userId, addDays(today, -29), today),
    getPeriodSummary(db, userId, addDays(today, -89), addDays(today, -30)),
  ]);
  const open = orders.filter((o) => o.status !== "ANNULEE");
  const unpaidCharges = open.reduce((s, o) => s + o.chargeLines.reduce((x, l) => x + Math.max(l.planned - l.actual, 0), 0), 0);
  let reservedForCharges = 0;
  for (const o of open) reservedForCharges += await orderReserve(db, o.id);
  const r = receivables(orders);
  return healthIndicator({
    free: overview.free,
    wallet: overview.wallet,
    avgMonthlyOut: Math.round(last90.totalOut / 3),
    unpaidCharges,
    reservedForCharges,
    overdueReceivables: r.overdueTotal,
    avgMonthlyRevenue: Math.round(last90.totals.REVENU_PRO / 3),
    budgetsOver: budgets.filter((b) => b.level === "DEPASSE").length,
    recentResult: last90.businessResult,
    revenueLast30: last30.totals.REVENU_PRO,
    revenuePrevMonthlyAvg: Math.round(prev60.totals.REVENU_PRO / 2),
  });
}
