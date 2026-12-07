/**
 * Effets d'une annulation d'opération Wallet sur les enveloppes (appelé par le service Wallet).
 * Module séparé pour éviter une dépendance circulaire entre Wallet et enveloppes.
 */
import type { DbClient } from "@/lib/wallet/service";

export async function envelopeBalance(db: DbClient, envelopeId: string): Promise<number> {
  const agg = await db.envelopeMovement.aggregate({ where: { envelopeId }, _sum: { amount: true } });
  return agg._sum.amount ?? 0;
}

/**
 * Annule un mouvement : remet l'argent prélevé dans l'enveloppe, ou retire ce qui avait été affecté
 * (dans la limite du solde de l'enveloppe, qui ne devient jamais négatif).
 */
export async function reverseMovement(db: DbClient, movementId: string, description: string) {
  const m = await db.envelopeMovement.findUniqueOrThrow({ where: { id: movementId }, include: { reversedBy: true } });
  if (m.reversedBy || m.kind === "ANNULATION") return null;
  let amount = -m.amount;
  if (amount < 0) amount = -Math.min(-amount, Math.max(await envelopeBalance(db, m.envelopeId), 0));
  return db.envelopeMovement.create({
    data: {
      envelopeId: m.envelopeId,
      amount,
      kind: "ANNULATION",
      date: m.date,
      description: description.slice(0, 300),
      transactionId: m.transactionId,
      allocationId: m.allocationId,
      orderId: m.orderId,
      goalId: m.goalId,
      reversesId: m.id,
    },
  });
}

/** Une opération Wallet est annulée : ses prélèvements et la répartition qu'elle a déclenchée le sont aussi. */
export async function reverseEnvelopeEffects(db: DbClient, transactionId: string) {
  const movements = await db.envelopeMovement.findMany({
    where: { transactionId, reversedBy: null, NOT: { kind: "ANNULATION" } },
  });
  for (const m of movements) await reverseMovement(db, m.id, "Annulation de l'opération Wallet liée");
  await db.allocation.updateMany({ where: { sourceTransactionId: transactionId, status: "APPLIQUEE" }, data: { status: "ANNULEE" } });
}

/**
 * Paie une dépense depuis une enveloppe : prélève au plus le solde de l'enveloppe
 * (le reste éventuel est payé avec l'argent libre). Retourne le montant prélevé.
 */
export async function withdrawForExpense(
  db: DbClient,
  userId: string,
  input: { envelopeId: string; transactionId: string; amount: number; date: Date; description: string; orderId?: string | null; maxFromOrderReserve?: boolean },
): Promise<number> {
  const env = await db.envelope.findFirst({ where: { id: input.envelopeId, userId } });
  if (!env) throw new Error("Enveloppe introuvable.");
  let available = Math.max(await envelopeBalance(db, env.id), 0);
  if (input.orderId && input.maxFromOrderReserve) available = Math.min(available, await orderReserve(db, input.orderId));
  const taken = Math.min(input.amount, available);
  if (taken <= 0) return 0;
  await db.envelopeMovement.create({
    data: {
      envelopeId: env.id,
      amount: -taken,
      kind: "PRELEVEMENT",
      date: input.date,
      description: input.description.slice(0, 300),
      transactionId: input.transactionId,
      orderId: input.orderId ?? null,
    },
  });
  return taken;
}

/** Montant encore réservé pour les charges d'une commande. */
export async function orderReserve(db: DbClient, orderId: string): Promise<number> {
  const agg = await db.envelopeMovement.aggregate({ where: { orderId }, _sum: { amount: true } });
  return agg._sum.amount ?? 0;
}

export async function engagementsEnvelope(db: DbClient, userId: string) {
  return db.envelope.findFirst({ where: { userId, kind: "ENGAGEMENTS", active: true } });
}

