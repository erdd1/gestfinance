/** Retours clients et amélioration continue. */
import type { Db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { isIsoDate } from "@/lib/periods";
import { WalletError, fromDbDate, toDbDate } from "@/lib/wallet/service";

export class FeedbackError extends WalletError {}

export type FeedbackType = "SATISFACTION" | "SUGGESTION" | "DIFFICULTE" | "RECLAMATION" | "CORRECTION" | "TEMOIGNAGE" | "RECOMMANDATION";
export type ActionStatus = "AUCUNE" | "A_FAIRE" | "EN_COURS" | "FAITE";

export const FEEDBACK_TYPE_LABELS: Record<FeedbackType, string> = {
  SATISFACTION: "Satisfaction",
  SUGGESTION: "Suggestion",
  DIFFICULTE: "Difficulté",
  RECLAMATION: "Réclamation",
  CORRECTION: "Demande de correction",
  TEMOIGNAGE: "Témoignage",
  RECOMMANDATION: "Recommandation",
};

export const ACTION_STATUS_LABELS: Record<ActionStatus, string> = {
  AUCUNE: "Aucune action",
  A_FAIRE: "À faire",
  EN_COURS: "En cours",
  FAITE: "Faite",
};

/** Types de retour qui signalent un problème. */
export const PROBLEM_TYPES: FeedbackType[] = ["DIFFICULTE", "RECLAMATION", "CORRECTION"];

const TYPES = Object.keys(FEEDBACK_TYPE_LABELS) as FeedbackType[];
const STATUSES = Object.keys(ACTION_STATUS_LABELS) as ActionStatus[];

export type FeedbackInput = {
  clientId?: unknown;
  orderId?: unknown;
  date: unknown;
  channel?: unknown;
  type: unknown;
  comment: unknown;
  author?: unknown;
  rating?: number | null;
  action?: unknown;
  actionOwner?: unknown;
  actionDueDate?: unknown;
  actionStatus?: unknown;
};

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

function fields(input: FeedbackInput) {
  if (typeof input.type !== "string" || !(TYPES as string[]).includes(input.type)) throw new FeedbackError("Choisissez le type de retour.");
  const comment = text(input.comment, 2000);
  if (comment.length < 2) throw new FeedbackError("Écrivez le commentaire du client.");
  if (!isIsoDate(input.date)) throw new FeedbackError("Date invalide.");
  const rating = input.rating ?? null;
  if (rating !== null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) throw new FeedbackError("La note va de 1 à 5.");
  const action = text(input.action, 500);
  let actionStatus: ActionStatus =
    typeof input.actionStatus === "string" && (STATUSES as string[]).includes(input.actionStatus) ? (input.actionStatus as ActionStatus) : "AUCUNE";
  if (action && actionStatus === "AUCUNE") actionStatus = "A_FAIRE";
  if (!action) actionStatus = "AUCUNE";
  const due = input.actionDueDate;
  if (due && !isIsoDate(due)) throw new FeedbackError("Échéance de l'action invalide.");
  return {
    date: toDbDate(input.date),
    channel: text(input.channel, 40),
    type: input.type as FeedbackType,
    comment,
    author: text(input.author, 120),
    rating,
    action,
    actionOwner: action ? text(input.actionOwner, 120) || "Propriétaire" : "",
    actionDueDate: action && due ? toDbDate(due as string) : null,
    actionStatus,
  };
}

/** Un retour est lié à une prestation précise (commande), ou au client seul. */
export async function createFeedback(db: Db, userId: string, input: FeedbackInput) {
  let clientId = typeof input.clientId === "string" ? input.clientId : "";
  let orderId: string | null = null;
  if (typeof input.orderId === "string" && input.orderId) {
    const order = await db.order.findFirst({ where: { id: input.orderId, userId } });
    if (!order) throw new FeedbackError("Commande introuvable.");
    orderId = order.id;
    clientId = order.clientId;
  }
  if (!clientId || !(await db.client.findFirst({ where: { id: clientId, userId } }))) throw new FeedbackError("Client introuvable.");
  return db.feedback.create({ data: { ...fields(input), userId, clientId, orderId } });
}

export async function updateFeedback(db: Db, userId: string, id: string, input: FeedbackInput) {
  const f = await db.feedback.findFirst({ where: { id, userId } });
  if (!f) throw new FeedbackError("Retour introuvable.");
  return db.feedback.update({ where: { id }, data: fields(input) });
}

export async function listFeedback(
  db: Db,
  userId: string,
  filter: { clientId?: string; orderId?: string; type?: FeedbackType; activity?: string; from?: string; to?: string; openActions?: boolean } = {},
) {
  const where: Prisma.FeedbackWhereInput = {
    userId,
    ...(filter.clientId ? { clientId: filter.clientId } : {}),
    ...(filter.orderId ? { orderId: filter.orderId } : {}),
    ...(filter.type ? { type: filter.type } : {}),
    ...(filter.activity ? { order: { activity: filter.activity as never } } : {}),
    ...(filter.openActions ? { actionStatus: { in: ["A_FAIRE", "EN_COURS"] } } : {}),
    ...(filter.from || filter.to
      ? { date: { ...(filter.from ? { gte: toDbDate(filter.from) } : {}), ...(filter.to ? { lte: toDbDate(filter.to) } : {}) } }
      : {}),
  };
  const rows = await db.feedback.findMany({
    where,
    include: { client: { select: { id: true, name: true } }, order: { select: { id: true, title: true, activity: true, catalogItem: { select: { name: true } } } } },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });
  return rows.map((r) => ({ ...r, dateIso: fromDbDate(r.date), actionDueIso: r.actionDueDate ? fromDbDate(r.actionDueDate) : null }));
}

type StatRow = { type: FeedbackType; rating: number | null; actionStatus: ActionStatus; prestation: string | null };

/** Statistiques : types les plus fréquents, problèmes récurrents, prestations les mieux notées. */
export function feedbackStats(rows: StatRow[]) {
  const byType = TYPES.map((t) => ({ type: t, count: rows.filter((r) => r.type === t).length })).filter((x) => x.count > 0).sort((a, b) => b.count - a.count);
  const rated = rows.filter((r) => r.rating !== null);
  const avgRating = rated.length ? Math.round((rated.reduce((s, r) => s + r.rating!, 0) / rated.length) * 10) / 10 : null;
  const problems = rows.filter((r) => PROBLEM_TYPES.includes(r.type));
  const problemsByPrestation = new Map<string, number>();
  for (const p of problems) {
    const k = p.prestation ?? "Sans prestation";
    problemsByPrestation.set(k, (problemsByPrestation.get(k) ?? 0) + 1);
  }
  const ratings = new Map<string, number[]>();
  for (const r of rated) {
    if (!r.prestation) continue;
    ratings.set(r.prestation, [...(ratings.get(r.prestation) ?? []), r.rating!]);
  }
  const bestRated = [...ratings.entries()]
    .map(([prestation, list]) => ({ prestation, avg: Math.round((list.reduce((s, x) => s + x, 0) / list.length) * 10) / 10, count: list.length }))
    .sort((a, b) => b.avg - a.avg || b.count - a.count);
  return {
    total: rows.length,
    byType,
    avgRating,
    problemCount: problems.length,
    recurrentProblems: [...problemsByPrestation.entries()].filter(([, n]) => n >= 2).map(([prestation, count]) => ({ prestation, count })).sort((a, b) => b.count - a.count),
    bestRated,
    openActions: rows.filter((r) => r.actionStatus === "A_FAIRE" || r.actionStatus === "EN_COURS").length,
  };
}
