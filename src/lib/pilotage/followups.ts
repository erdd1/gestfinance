/**
 * Relances et fidélisation. Les relances sont des rappels pour le propriétaire :
 * aucun message WhatsApp, SMS ou e-mail n'est envoyé automatiquement.
 */
import type { Db } from "@/lib/db";
import { addDays, isIsoDate, todayIso } from "@/lib/periods";
import { WalletError, fromDbDate, toDbDate, type DbClient } from "@/lib/wallet/service";

export class FollowUpError extends WalletError {}

export const DEFAULT_FOLLOW_UP_DAYS = [2, 7, 30, 60];

/** Objectif proposé selon le délai après livraison (modifiable sur chaque relance). */
export function defaultObjective(days: number): string {
  if (days <= 3) return "Vérifier que tout fonctionne et que le client est satisfait";
  if (days <= 10) return "Recueillir un retour, et un témoignage si le client est content";
  if (days <= 40) return "Proposer un suivi : maintenance, mise à jour ou service complémentaire";
  if (days <= 90) return "Demander une recommandation auprès de son entourage";
  return "Prendre des nouvelles et entretenir la relation";
}

/** Calendrier de relances à partir de la date de livraison. */
export function planFollowUps(deliveredIso: string, days: number[]) {
  return [...new Set(days)]
    .filter((d) => Number.isInteger(d) && d > 0)
    .sort((a, b) => a - b)
    .map((d) => ({ days: d, dueDate: addDays(deliveredIso, d), objective: defaultObjective(d) }));
}

export function validateDays(days: number[]): number[] {
  const clean = [...new Set(days)].sort((a, b) => a - b);
  if (clean.length > 10) throw new FollowUpError("10 relances au maximum.");
  if (clean.some((d) => !Number.isInteger(d) || d < 1 || d > 365)) throw new FollowUpError("Chaque délai doit être un nombre de jours entre 1 et 365.");
  return clean;
}

/** Parse « 2, 7, 30, 60 » ou « J+2 J+7 ». */
export function parseDays(input: string): number[] {
  return input
    .split(/[\s,;]+/)
    .map((t) => t.replace(/^j\+?/i, ""))
    .filter(Boolean)
    .map((t) => (/^\d+$/.test(t) ? Number(t) : Number.NaN));
}

export type FollowUpBucket = "EN_RETARD" | "AUJOURDHUI" | "A_VENIR" | "FAITE" | "ANNULEE";

export function bucket(f: { status: string; dueDate: string }, today: string): FollowUpBucket {
  if (f.status === "FAITE") return "FAITE";
  if (f.status === "ANNULEE") return "ANNULEE";
  if (f.dueDate < today) return "EN_RETARD";
  if (f.dueDate === today) return "AUJOURDHUI";
  return "A_VENIR";
}

/**
 * Programme les relances d'une commande livrée (une seule fois). Calendrier : celui de la prestation
 * du catalogue s'il existe, sinon le calendrier par défaut. Les commissions ne sont pas concernées.
 */
export async function scheduleFollowUpsForOrder(db: DbClient, userId: string, orderId: string) {
  const order = await db.order.findFirst({ where: { id: orderId, userId }, include: { catalogItem: true, user: { select: { followUpDays: true } } } });
  if (!order || order.status !== "TERMINEE" || order.followUpsScheduledAt || order.activity === "COMMISSION") return [];
  const days = order.catalogItem?.followUpDays.length ? order.catalogItem.followUpDays : order.user.followUpDays;
  const delivered = fromDbDate(order.deliveredAt ?? toDbDate(todayIso()));
  const plan = planFollowUps(delivered, days);
  await db.followUp.createMany({
    data: plan.map((p) => ({ userId, clientId: order.clientId, orderId, dueDate: toDbDate(p.dueDate), objective: `J+${p.days} — ${p.objective}` })),
  });
  await db.order.update({ where: { id: orderId }, data: { followUpsScheduledAt: new Date() } });
  await db.orderEvent.create({ data: { orderId, detail: `Relances programmées : ${plan.map((p) => `J+${p.days}`).join(", ")}` } });
  return plan;
}

function text(v: unknown, max: number) {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function dateOf(v: unknown, label = "Date"): Date {
  if (!isIsoDate(v)) throw new FollowUpError(`${label} invalide.`);
  return toDbDate(v);
}

export async function createFollowUp(db: Db, userId: string, input: { clientId: unknown; orderId?: unknown; dueDate: unknown; objective: unknown; notes?: unknown }) {
  if (typeof input.clientId !== "string") throw new FollowUpError("Choisissez un client.");
  const client = await db.client.findFirst({ where: { id: input.clientId, userId } });
  if (!client) throw new FollowUpError("Client introuvable.");
  let orderId: string | null = null;
  if (typeof input.orderId === "string" && input.orderId) {
    const o = await db.order.findFirst({ where: { id: input.orderId, userId, clientId: client.id } });
    if (!o) throw new FollowUpError("Commande introuvable pour ce client.");
    orderId = o.id;
  }
  const objective = text(input.objective, 200);
  if (objective.length < 2) throw new FollowUpError("Indiquez l'objectif de la relance.");
  return db.followUp.create({ data: { userId, clientId: client.id, orderId, dueDate: dateOf(input.dueDate, "Date prévue"), objective, notes: text(input.notes, 1000) } });
}

async function owned(db: Db, userId: string, id: string) {
  const f = await db.followUp.findFirst({ where: { id, userId } });
  if (!f) throw new FollowUpError("Relance introuvable.");
  return f;
}

export async function updateFollowUp(db: Db, userId: string, id: string, input: { dueDate: unknown; objective: unknown; notes?: unknown }) {
  await owned(db, userId, id);
  const objective = text(input.objective, 200);
  if (objective.length < 2) throw new FollowUpError("Indiquez l'objectif de la relance.");
  return db.followUp.update({ where: { id }, data: { dueDate: dateOf(input.dueDate, "Date prévue"), objective, notes: text(input.notes, 1000) } });
}

/** Après le contact : date, canal, résultat, prochaine action (et éventuellement la relance suivante). */
export async function completeFollowUp(
  db: Db,
  userId: string,
  id: string,
  input: { date: unknown; channel: unknown; result: unknown; nextAction?: unknown; nextDate?: unknown },
) {
  const f = await owned(db, userId, id);
  if (f.status !== "A_FAIRE") throw new FollowUpError("Cette relance est déjà traitée.");
  const result = text(input.result, 1000);
  if (result.length < 2) throw new FollowUpError("Notez le résultat du contact.");
  const nextAction = text(input.nextAction, 300);
  const nextDate = input.nextDate ? dateOf(input.nextDate, "Date de la prochaine relance") : null;
  if (nextDate && !nextAction) throw new FollowUpError("Précisez la prochaine action.");
  return db.$transaction(async (tx) => {
    await tx.followUp.update({
      where: { id },
      data: { status: "FAITE", doneAt: dateOf(input.date), channel: text(input.channel, 40), result, nextAction },
    });
    if (nextDate) {
      await tx.followUp.create({ data: { userId, clientId: f.clientId, orderId: f.orderId, dueDate: nextDate, objective: nextAction } });
    }
  });
}

export async function cancelFollowUp(db: Db, userId: string, id: string) {
  const f = await owned(db, userId, id);
  if (f.status !== "A_FAIRE") throw new FollowUpError("Cette relance est déjà traitée.");
  return db.followUp.update({ where: { id }, data: { status: "ANNULEE" } });
}

export async function setDefaultFollowUpDays(db: Db, userId: string, days: number[]) {
  return db.user.update({ where: { id: userId }, data: { followUpDays: validateDays(days) } });
}

export async function setCatalogFollowUpDays(db: Db, userId: string, catalogItemId: string, days: number[]) {
  const item = await db.catalogItem.findFirst({ where: { id: catalogItemId, userId } });
  if (!item) throw new FollowUpError("Prestation introuvable.");
  return db.catalogItem.update({ where: { id: item.id }, data: { followUpDays: days.length ? validateDays(days) : [] } });
}

export async function listFollowUps(db: Db, userId: string, filter: { clientId?: string; orderId?: string } = {}, today = todayIso()) {
  const rows = await db.followUp.findMany({
    where: { userId, ...filter },
    include: { client: { select: { id: true, name: true, phone: true, whatsapp: true } }, order: { select: { id: true, title: true } } },
    orderBy: [{ dueDate: "asc" }, { createdAt: "asc" }],
  });
  return rows.map((r) => {
    const dueIso = fromDbDate(r.dueDate);
    return { ...r, dueIso, doneIso: r.doneAt ? fromDbDate(r.doneAt) : null, bucket: bucket({ status: r.status, dueDate: dueIso }, today) };
  });
}

/** Dernier contact et prochaine relance d'un client. */
export async function clientContactSummary(db: Db, userId: string, clientId: string) {
  const [last, next] = await Promise.all([
    db.followUp.findFirst({ where: { userId, clientId, status: "FAITE" }, orderBy: { doneAt: "desc" } }),
    db.followUp.findFirst({ where: { userId, clientId, status: "A_FAIRE" }, orderBy: { dueDate: "asc" } }),
  ]);
  return {
    lastContact: last?.doneAt ? { date: fromDbDate(last.doneAt), channel: last.channel, result: last.result } : null,
    nextFollowUp: next ? { date: fromDbDate(next.dueDate), objective: next.objective } : null,
  };
}
