/**
 * Bilan mensuel : généré au 1er du mois pour le mois écoulé, figé en base, puis notifié.
 * Deux visions séparées : trésorerie (encaissements/décaissements du mois) et activité (commandes).
 */
import type { Db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { formatFCFA } from "@/lib/money";
import { addDays, buildPeriod, todayIso } from "@/lib/periods";
import { getPeriodSummary, toDbDate } from "@/lib/wallet/service";
import { activityBreakdown, listOrders, receivables } from "@/lib/orders/service";
import { budgetReport, listGoals } from "@/lib/envelopes/service";
import { ACTIVITY_LABELS, type Activity } from "@/lib/orders/calc";
import type { PeriodSummary } from "@/lib/wallet/calc";

export type MonthlyReportData = {
  month: string;
  label: string;
  from: string;
  to: string;
  generatedOn: string;
  method: string;
  current: PeriodSummary;
  previous: PeriodSummary;
  byActivity: { activity: Activity | null; label: string; revenue: number; directCosts: number; margin: number }[];
  directCosts: number;
  envelopes: { name: string; endBalance: number; change: number }[];
  savingsChange: number;
  goals: { name: string; saved: number; target: number; percent: number }[];
  receivables: { total: number; overdueTotal: number; overdueCount: number };
  budgetsOver: { name: string; overrun: number }[];
  ordersOverBudget: { title: string; variance: number }[];
  ordersDelivered: number;
  positives: string[];
  risks: string[];
};

/** « 2026-12 » → période du mois. */
export function monthPeriod(month: string) {
  return buildPeriod("mois", `${month}-01`);
}

export function previousMonth(month: string): string {
  return addDays(`${month}-01`, -1).slice(0, 7);
}

/** Résumé en langage simple : points positifs et risques à surveiller. */
export function plainSummary(d: Pick<MonthlyReportData, "current" | "previous" | "receivables" | "budgetsOver" | "ordersOverBudget" | "savingsChange" | "byActivity">) {
  const positives: string[] = [];
  const risks: string[] = [];
  const c = d.current, p = d.previous;
  if (c.businessResult > 0) positives.push(`Le business a dégagé ${formatFCFA(c.businessResult)} sur le mois (revenus − dépenses pro).`);
  else if (c.businessResult < 0) risks.push(`Le business a coûté plus qu'il n'a rapporté : ${formatFCFA(c.businessResult)}.`);
  if (p.totals.REVENU_PRO > 0) {
    const diff = c.totals.REVENU_PRO - p.totals.REVENU_PRO;
    const pct = Math.round((diff / p.totals.REVENU_PRO) * 100);
    if (pct >= 10) positives.push(`Revenus du business en hausse de ${pct} % par rapport au mois précédent.`);
    if (pct <= -10) risks.push(`Revenus du business en baisse de ${-pct} % par rapport au mois précédent.`);
  }
  const best = [...d.byActivity].filter((a) => a.activity).sort((a, b) => b.margin - a.margin)[0];
  if (best && best.margin > 0) positives.push(`Activité la plus rentable : ${best.label} (${formatFCFA(best.margin)}).`);
  if (d.savingsChange > 0) positives.push(`${formatFCFA(d.savingsChange)} ajoutés à l'épargne et aux réserves.`);
  if (d.savingsChange < 0) risks.push(`Épargne et réserves en baisse de ${formatFCFA(-d.savingsChange)}.`);
  if (c.netCashFlow < 0) risks.push(`Plus de sorties que d'entrées : ${formatFCFA(c.netCashFlow)} sur le mois.`);
  if (c.totals.RETRAIT_PERSO > 0 && c.totals.REVENU_PRO > 0 && c.totals.RETRAIT_PERSO > c.totals.REVENU_PRO / 2) {
    risks.push(`Les dépenses personnelles (${formatFCFA(c.totals.RETRAIT_PERSO)}) dépassent la moitié des revenus du business.`);
  }
  if (d.receivables.overdueCount > 0) risks.push(`${d.receivables.overdueCount} paiement(s) client en retard : ${formatFCFA(d.receivables.overdueTotal)} à relancer.`);
  for (const b of d.budgetsOver) risks.push(`Budget « ${b.name} » dépassé de ${formatFCFA(b.overrun)}.`);
  for (const o of d.ordersOverBudget) risks.push(`Commande « ${o.title} » : charges supérieures au prévu de ${formatFCFA(o.variance)}.`);
  if (positives.length === 0) positives.push("Mois calme : pas de point positif particulier à signaler.");
  if (risks.length === 0) risks.push("Aucun risque particulier détecté.");
  return { positives, risks };
}

export async function buildMonthlyReport(db: Db, userId: string, month: string, today = todayIso()): Promise<MonthlyReportData> {
  const period = monthPeriod(month);
  const prev = monthPeriod(previousMonth(month));
  const [current, previous, byActivity, envelopes, orders, budgets, goals] = await Promise.all([
    getPeriodSummary(db, userId, period.from, period.to),
    getPeriodSummary(db, userId, prev.from, prev.to),
    activityBreakdown(db, userId, period.from, period.to),
    db.envelope.findMany({ where: { userId }, orderBy: { position: "asc" } }),
    listOrders(db, userId, {}, today),
    budgetReport(db, userId, period.to),
    listGoals(db, userId),
  ]);
  const envRows = [];
  let savingsChange = 0;
  for (const e of envelopes) {
    const [end, change] = await Promise.all([
      db.envelopeMovement.aggregate({ where: { envelopeId: e.id, date: { lte: toDbDate(period.to) } }, _sum: { amount: true } }),
      db.envelopeMovement.aggregate({ where: { envelopeId: e.id, date: { gte: toDbDate(period.from), lte: toDbDate(period.to) } }, _sum: { amount: true } }),
    ]);
    const row = { name: e.name, endBalance: end._sum.amount ?? 0, change: change._sum.amount ?? 0 };
    if (e.kind === "EPARGNE" || e.kind === "SECURITE") savingsChange += row.change;
    if (row.endBalance !== 0 || row.change !== 0) envRows.push(row);
  }
  const r = receivables(orders);
  const inMonth = (iso: string | null) => iso !== null && iso >= period.from && iso <= period.to;
  const base = {
    current,
    previous,
    byActivity: byActivity.map((a) => ({ ...a, label: a.activity ? ACTIVITY_LABELS[a.activity] : "Non rattaché à une commande" })),
    receivables: { total: r.total, overdueTotal: r.overdueTotal, overdueCount: r.overdueCount },
    budgetsOver: budgets.filter((b) => b.level === "DEPASSE").map((b) => ({ name: b.name, overrun: b.overrun })),
    ordersOverBudget: orders
      .filter((o) => o.charges.overBudget && o.chargeLines.some((l) => l.transactions.some((t) => inMonth(t.date.toISOString().slice(0, 10)))))
      .map((o) => ({ title: o.title, variance: o.charges.variance })),
    savingsChange,
  };
  return {
    month,
    label: period.label,
    from: period.from,
    to: period.to,
    generatedOn: today,
    method:
      "Vision trésorerie : montants réellement encaissés et décaissés dans le mois (annulations déduites). " +
      "Bénéfice du business = argent reçu des clients − dépenses professionnelles, avant impôts ; le salaire, les retraits " +
      "personnels et le solde d'ouverture n'y entrent pas. Créances : situation au jour du bilan.",
    ...base,
    directCosts: byActivity.reduce((s, a) => s + a.directCosts, 0),
    envelopes: envRows,
    goals: goals.map((g) => ({ name: g.name, saved: g.saved, target: g.target, percent: g.percent })),
    ordersDelivered: orders.filter((o) => o.status === "TERMINEE" && o.deliveredAt && inMonth(o.deliveredAt.toISOString().slice(0, 10))).length,
    ...plainSummary(base),
  };
}

/**
 * Génère les bilans manquants des mois terminés (jusqu'à 3 mois en arrière, à partir de la première
 * opération). Retourne les mois nouvellement créés.
 */
export async function ensureMonthlyReports(db: Db, userId: string, today = todayIso()): Promise<string[]> {
  const first = await db.transaction.findFirst({ where: { userId }, orderBy: { date: "asc" }, select: { date: true } });
  if (!first) return [];
  const firstMonth = first.date.toISOString().slice(0, 7);
  const created: string[] = [];
  let month = previousMonth(today.slice(0, 7));
  for (let i = 0; i < 3 && month >= firstMonth; i++, month = previousMonth(month)) {
    if (await db.monthlyReport.findUnique({ where: { userId_month: { userId, month } } })) continue;
    const data = await buildMonthlyReport(db, userId, month, today);
    await db.monthlyReport.create({ data: { userId, month, data: data as unknown as Prisma.InputJsonValue } });
    created.push(month);
  }
  return created;
}

export async function getMonthlyReport(db: Db, userId: string, month: string) {
  const r = await db.monthlyReport.findUnique({ where: { userId_month: { userId, month } } });
  return r ? { ...r, data: r.data as unknown as MonthlyReportData } : null;
}
