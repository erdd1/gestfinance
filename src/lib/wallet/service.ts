/**
 * Opérations du Wallet sur la base de données. Indépendant de Next.js (testable).
 * Règle d'or : une opération n'est jamais modifiée ni supprimée. On l'annule par une opération
 * inverse, puis on saisit éventuellement l'opération correcte.
 */
import type { Db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { MAX_AMOUNT } from "@/lib/money";
import { isIsoDate } from "@/lib/periods";
import { logEvent } from "@/lib/auth/core";
import { reverseEnvelopeEffects, withdrawForExpense } from "@/lib/envelopes/effects";
import { groupDirection, summarize, walletBalance, type Direction, type Group, type PeriodSummary } from "./calc";

export class WalletError extends Error {}

/** Client de base de données, ou client d'une transaction en cours. */
export type DbClient = Db | Prisma.TransactionClient;

export const REFUND_CODE = "REMBOURSEMENT_CLIENT";

export const DEFAULT_CATEGORIES: { name: string; group: Group; isSystem?: boolean; code?: string; direction?: Direction }[] = [
  { name: "Solde d'ouverture", group: "OUVERTURE", isSystem: true, code: "OUVERTURE" },
  // Sortie classée en revenus du business : un remboursement réduit le chiffre encaissé.
  { name: "Remboursement client", group: "REVENU_PRO", isSystem: true, code: REFUND_CODE, direction: "OUT" },
  { name: "Paiement client", group: "REVENU_PRO" },
  { name: "Vente de gadget", group: "REVENU_PRO" },
  { name: "Commission de mise en relation", group: "REVENU_PRO" },
  { name: "Salaire", group: "SALAIRE", isSystem: true, code: "SALAIRE" },
  { name: "Autre revenu", group: "AUTRE_REVENU" },
  { name: "Internet", group: "DEPENSE_PRO" },
  { name: "Transport", group: "DEPENSE_PRO" },
  { name: "Matériel", group: "DEPENSE_PRO" },
  { name: "Publicité", group: "DEPENSE_PRO" },
  { name: "Sous-traitance", group: "DEPENSE_PRO" },
  { name: "Dépense personnelle", group: "RETRAIT_PERSO" },
  { name: "Imprévu", group: "AUTRE_SORTIE" },
];

export function toDbDate(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

export function fromDbDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export async function seedDefaultCategories(db: Db, userId: string) {
  await db.category.createMany({
    data: DEFAULT_CATEGORIES.map((c) => ({
      userId,
      name: c.name,
      group: c.group,
      direction: c.direction ?? groupDirection(c.group),
      isSystem: c.isSystem ?? false,
      code: c.code ?? null,
    })),
    skipDuplicates: true,
  });
}

// ---------- Catégories ----------

function cleanName(name: unknown): string {
  const value = typeof name === "string" ? name.trim().replace(/\s+/g, " ") : "";
  if (value.length < 2 || value.length > 60) throw new WalletError("Le nom doit contenir entre 2 et 60 caractères.");
  return value;
}

export async function createCategory(db: Db, userId: string, input: { name: unknown; group: Group }) {
  if (input.group === "OUVERTURE") throw new WalletError("Ce groupe est réservé au solde d'ouverture.");
  const name = cleanName(input.name);
  const direction = groupDirection(input.group);
  const exists = await db.category.findFirst({ where: { userId, direction, name: { equals: name, mode: "insensitive" } } });
  if (exists) throw new WalletError("Une catégorie porte déjà ce nom.");
  return db.category.create({ data: { userId, name, group: input.group, direction } });
}

async function ownedEditableCategory(db: Db, userId: string, id: string) {
  const cat = await db.category.findFirst({ where: { id, userId } });
  if (!cat) throw new WalletError("Catégorie introuvable.");
  if (cat.isSystem) throw new WalletError("Cette catégorie système ne peut pas être modifiée.");
  return cat;
}

export async function renameCategory(db: Db, userId: string, id: string, name: unknown) {
  const cat = await ownedEditableCategory(db, userId, id);
  const clean = cleanName(name);
  const exists = await db.category.findFirst({
    where: { userId, direction: cat.direction, name: { equals: clean, mode: "insensitive" }, NOT: { id } },
  });
  if (exists) throw new WalletError("Une catégorie porte déjà ce nom.");
  return db.category.update({ where: { id }, data: { name: clean } });
}

export async function setCategoryActive(db: Db, userId: string, id: string, active: boolean) {
  await ownedEditableCategory(db, userId, id);
  return db.category.update({ where: { id }, data: { active } });
}

// ---------- Opérations ----------

export type TxInput = {
  direction: Direction;
  amount: number | null;
  date: unknown;
  categoryId: unknown;
  description?: unknown;
};

/**
 * Valide une opération. La catégorie « Remboursement client » n'est utilisable que depuis une commande
 * (allowRefund), pour que chaque remboursement reste rattaché à son client.
 */
export async function validateTx(db: DbClient, userId: string, input: TxInput, opts: { allowRefund?: boolean } = {}) {
  if (input.amount === null || !Number.isSafeInteger(input.amount) || input.amount <= 0 || input.amount > MAX_AMOUNT) {
    throw new WalletError("Montant invalide : saisissez un nombre entier de FCFA supérieur à 0.");
  }
  if (!isIsoDate(input.date)) throw new WalletError("Date invalide.");
  if (typeof input.categoryId !== "string" || !input.categoryId) throw new WalletError("Choisissez une catégorie.");
  const cat = await db.category.findFirst({ where: { id: input.categoryId, userId } });
  if (!cat || !cat.active) throw new WalletError("Catégorie introuvable ou désactivée.");
  if (cat.group === "OUVERTURE") throw new WalletError("Utilisez les paramètres pour le solde d'ouverture.");
  if (cat.code === REFUND_CODE && !opts.allowRefund) {
    throw new WalletError("Un remboursement s'enregistre depuis la commande concernée.");
  }
  if (cat.direction !== input.direction) throw new WalletError("Cette catégorie ne correspond pas au type d'opération.");
  const description = typeof input.description === "string" ? input.description.trim().slice(0, 300) : "";
  return { direction: input.direction, amount: input.amount, date: toDbDate(input.date), categoryId: cat.id, description };
}

export async function addTransaction(db: DbClient, userId: string, input: TxInput) {
  const data = await validateTx(db, userId, input);
  return db.transaction.create({ data: { ...data, userId, kind: "NORMAL" } });
}

/** L'annulation garde les rattachements (commande, charge) : les montants liés se compensent. */
async function reverseInside(tx: DbClient, userId: string, txId: string) {
  const original = await tx.transaction.findFirst({ where: { id: txId, userId }, include: { reversedBy: true } });
  if (!original) throw new WalletError("Opération introuvable.");
  if (original.kind === "REVERSAL") throw new WalletError("Une annulation ne peut pas être annulée.");
  if (original.reversedBy) throw new WalletError("Cette opération est déjà annulée.");
  // Les enveloppes suivent : l'argent prélevé y revient, la répartition déclenchée est retirée.
  await reverseEnvelopeEffects(tx, original.id);
  return tx.transaction.create({
    data: {
      userId,
      direction: original.direction === "IN" ? "OUT" : "IN",
      amount: original.amount,
      date: original.date,
      categoryId: original.categoryId,
      description: `Annulation : ${original.description}`.slice(0, 300),
      kind: "REVERSAL",
      reversesId: original.id,
      orderId: original.orderId,
      orderChargeId: original.orderChargeId,
    },
  });
}

/** Annule une opération (opération inverse tracée). */
export async function reverseTransaction(db: Db, userId: string, txId: string, reason: string, ip?: string | null) {
  const original = await db.transaction.findFirst({ where: { id: txId, userId } });
  if (original?.kind === "OPENING") throw new WalletError("Modifiez le solde d'ouverture depuis les paramètres.");
  const reversal = await db.$transaction((tx) => reverseInside(tx, userId, txId));
  await logEvent(db, "TRANSACTION_REVERSED", { userId, ip, detail: `${txId} — ${reason}`.slice(0, 500) });
  return reversal;
}

/** Corrige une opération : annulation + nouvelle opération liée, dans une seule transaction. */
export async function correctTransaction(
  db: Db,
  userId: string,
  txId: string,
  input: Omit<TxInput, "direction">,
  ip?: string | null,
) {
  const original = await db.transaction.findFirst({ where: { id: txId, userId } });
  if (!original) throw new WalletError("Opération introuvable.");
  if (original.kind !== "NORMAL") throw new WalletError("Seule une opération normale peut être corrigée.");
  const linked = Boolean(original.orderId || original.orderChargeId);
  const data = await validateTx(db, userId, { ...input, direction: original.direction }, { allowRefund: linked });
  const withdrawals = await db.envelopeMovement.findMany({
    where: { transactionId: txId, kind: "PRELEVEMENT", reversedBy: null },
  });
  const created = await db.$transaction(async (tx) => {
    await reverseInside(tx, userId, txId);
    const fresh = await tx.transaction.create({
      data: {
        ...data,
        userId,
        kind: "NORMAL",
        replacesId: txId,
        orderId: original.orderId,
        orderChargeId: original.orderChargeId,
      },
    });
    // Une dépense payée depuis une enveloppe y reste prélevée, au nouveau montant.
    for (const w of withdrawals) {
      await withdrawForExpense(tx, userId, {
        envelopeId: w.envelopeId,
        transactionId: fresh.id,
        amount: fresh.amount,
        date: fresh.date,
        description: w.description,
        orderId: w.orderId,
      });
    }
    return fresh;
  });
  await logEvent(db, "TRANSACTION_CORRECTED", {
    userId,
    ip,
    detail: `${txId} → ${created.id} : ${original.amount} → ${created.amount} FCFA`,
  });
  return created;
}

// ---------- Solde d'ouverture ----------

export async function getOpening(db: Db, userId: string) {
  const tx = await db.transaction.findFirst({
    where: { userId, kind: "OPENING", reversedBy: null },
    orderBy: { createdAt: "desc" },
  });
  return tx ? { amount: tx.amount, date: fromDbDate(tx.date) } : null;
}

/**
 * Définit (ou redéfinit) le solde d'ouverture. Ce n'est jamais un revenu.
 * L'ancien solde d'ouverture est annulé par une opération inverse, puis le nouveau est enregistré.
 */
export async function setOpeningBalance(db: Db, userId: string, amount: number | null, date: unknown, ip?: string | null) {
  if (amount === null || !Number.isSafeInteger(amount) || amount < 0 || amount > MAX_AMOUNT) {
    throw new WalletError("Montant invalide : saisissez un nombre entier de FCFA (0 accepté).");
  }
  if (!isIsoDate(date)) throw new WalletError("Date invalide.");
  const cat = await db.category.findFirst({ where: { userId, code: "OUVERTURE" } });
  if (!cat) throw new WalletError("Catégorie système manquante.");
  const previous = await getOpening(db, userId);
  await db.$transaction(async (tx) => {
    const current = await tx.transaction.findMany({ where: { userId, kind: "OPENING", reversedBy: null } });
    for (const c of current) await reverseInside(tx, userId, c.id);
    await tx.transaction.create({
      data: {
        userId,
        direction: "IN",
        amount,
        date: toDbDate(date),
        categoryId: cat.id,
        description: "Solde d'ouverture",
        kind: "OPENING",
      },
    });
  });
  await logEvent(db, "OPENING_BALANCE_SET", {
    userId,
    ip,
    detail: previous ? `${previous.amount} (${previous.date}) → ${amount} (${date})` : `${amount} (${date})`,
  });
}

// ---------- Lectures ----------

export async function getBalance(db: Db, userId: string): Promise<number> {
  const sums = await db.transaction.groupBy({ by: ["direction"], where: { userId }, _sum: { amount: true } });
  return walletBalance(sums.map((s) => ({ direction: s.direction, amount: s._sum.amount ?? 0 })));
}

export async function getPeriodSummary(db: Db, userId: string, from: string, to: string): Promise<PeriodSummary> {
  const rows = await db.transaction.findMany({
    where: { userId, date: { gte: toDbDate(from), lte: toDbDate(to) } },
    select: { direction: true, amount: true, kind: true, category: { select: { group: true } } },
  });
  return summarize(rows.map((r) => ({ direction: r.direction, amount: r.amount, kind: r.kind, group: r.category.group })));
}

export async function listTransactions(
  db: Db,
  userId: string,
  filter: { from: string; to: string; direction?: Direction; categoryId?: string },
) {
  return db.transaction.findMany({
    where: {
      userId,
      date: { gte: toDbDate(filter.from), lte: toDbDate(filter.to) },
      ...(filter.direction ? { direction: filter.direction } : {}),
      ...(filter.categoryId ? { categoryId: filter.categoryId } : {}),
    },
    include: {
      order: { select: { id: true, title: true } },
      orderCharge: { select: { order: { select: { id: true, title: true } } } },
      category: { select: { name: true, group: true } },
      reversedBy: { select: { id: true, createdAt: true } },
      replacedBy: { select: { id: true } },
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });
}
