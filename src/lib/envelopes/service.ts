/**
 * Enveloppes virtuelles, assistant de répartition, objectifs et budgets. Indépendant de Next.js (testable).
 * Toute affectation est limitée à l'argent libre (solde Wallet − enveloppes) : les enveloppes ne
 * représentent jamais de l'argent supplémentaire, et ne deviennent jamais négatives.
 */
import type { Db } from "@/lib/db";
import { MAX_AMOUNT, formatFCFA } from "@/lib/money";
import { addDays, buildPeriod, isIsoDate, todayIso } from "@/lib/periods";
import { WalletError, fromDbDate, getBalance, toDbDate, type DbClient } from "@/lib/wallet/service";
import { getOrder } from "@/lib/orders/service";
import {
  DEFAULT_ENVELOPES,
  budgetStatus,
  chargeReserve,
  goalProgress,
  netExpense,
  proposeAllocation,
  unallocated,
  validateRules,
  type EnvelopeKind,
  type Rule,
} from "./calc";
import { engagementsEnvelope, envelopeBalance, orderReserve, reverseMovement } from "./effects";

export { engagementsEnvelope, orderReserve, withdrawForExpense } from "./effects";

export class EnvelopeError extends WalletError {}

function positiveAmount(value: number | null | undefined, label = "Montant"): number {
  if (value === null || value === undefined || !Number.isSafeInteger(value) || value <= 0 || value > MAX_AMOUNT) {
    throw new EnvelopeError(`${label} invalide : nombre entier de FCFA supérieur à 0.`);
  }
  return value;
}

function date(value: unknown): Date {
  if (!isIsoDate(value)) throw new EnvelopeError("Date invalide.");
  return toDbDate(value);
}

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

// ---------- Mise en place ----------

/** Crée les enveloppes proposées et un profil de répartition « Standard » (modifiables ensuite). */
export async function setupEnvelopes(db: Db, userId: string) {
  await db.envelope.createMany({
    data: DEFAULT_ENVELOPES.map((e, position) => ({ userId, name: e.name, kind: e.kind, description: e.description, position })),
    skipDuplicates: true,
  });
  if (await db.allocationProfile.count({ where: { userId } })) return;
  const envelopes = await db.envelope.findMany({ where: { userId } });
  const rules = DEFAULT_ENVELOPES.filter((e) => e.percent > 0).map((e, position) => ({
    envelopeId: envelopes.find((x) => x.kind === e.kind)!.id,
    mode: "PERCENT" as const,
    value: e.percent,
    position,
  }));
  await db.allocationProfile.create({ data: { userId, name: "Standard", isDefault: true, rules: { create: rules } } });
}

// ---------- Enveloppes ----------

export async function listEnvelopes(db: Db, userId: string, includeInactive = false) {
  const [envelopes, sums] = await Promise.all([
    db.envelope.findMany({ where: { userId, ...(includeInactive ? {} : { active: true }) }, orderBy: { position: "asc" } }),
    db.envelopeMovement.groupBy({ by: ["envelopeId"], where: { envelope: { userId } }, _sum: { amount: true } }),
  ]);
  const balance = new Map(sums.map((s) => [s.envelopeId, s._sum.amount ?? 0]));
  return envelopes.map((e) => ({ ...e, balance: balance.get(e.id) ?? 0 }));
}

/** Solde Wallet, total affecté et montant libre non affecté. */
export async function getAllocationOverview(db: Db, userId: string) {
  const [wallet, envelopes] = await Promise.all([getBalance(db, userId), listEnvelopes(db, userId, true)]);
  const allocated = envelopes.reduce((s, e) => s + e.balance, 0);
  return { wallet, allocated, free: unallocated(wallet, envelopes.map((e) => e.balance)), envelopes };
}

async function freeAmount(db: Db, userId: string) {
  return (await getAllocationOverview(db, userId)).free;
}

async function ownedEnvelope(db: DbClient, userId: string, id: unknown) {
  if (typeof id !== "string" || !id) throw new EnvelopeError("Choisissez une enveloppe.");
  const e = await db.envelope.findFirst({ where: { id, userId } });
  if (!e) throw new EnvelopeError("Enveloppe introuvable.");
  return e;
}

export async function createEnvelope(db: Db, userId: string, input: { name: unknown; description?: unknown; alertThreshold?: number | null }) {
  const name = text(input.name, 60);
  if (name.length < 2) throw new EnvelopeError("Nom : 2 caractères minimum.");
  if (await db.envelope.findFirst({ where: { userId, name: { equals: name, mode: "insensitive" } } })) {
    throw new EnvelopeError("Une enveloppe porte déjà ce nom.");
  }
  const last = await db.envelope.findFirst({ where: { userId }, orderBy: { position: "desc" } });
  return db.envelope.create({
    data: { userId, name, kind: "AUTRE", description: text(input.description, 300), alertThreshold: input.alertThreshold ?? null, position: (last?.position ?? -1) + 1 },
  });
}

export async function updateEnvelope(
  db: Db,
  userId: string,
  id: string,
  input: { name: unknown; description?: unknown; alertThreshold?: number | null; active?: boolean },
) {
  const env = await ownedEnvelope(db, userId, id);
  const name = text(input.name, 60);
  if (name.length < 2) throw new EnvelopeError("Nom : 2 caractères minimum.");
  if (input.active === false && (await envelopeBalance(db, id)) !== 0) {
    throw new EnvelopeError("Videz l'enveloppe (libérez ou transférez son solde) avant de la désactiver.");
  }
  if (input.alertThreshold !== null && input.alertThreshold !== undefined && (!Number.isSafeInteger(input.alertThreshold) || input.alertThreshold < 0)) {
    throw new EnvelopeError("Seuil d'alerte invalide.");
  }
  return db.envelope.update({
    where: { id: env.id },
    data: { name, description: text(input.description, 300), alertThreshold: input.alertThreshold ?? null, active: input.active ?? env.active },
  });
}

/** Affecte de l'argent libre à une enveloppe (éventuellement pour un objectif). */
export async function allocateFree(
  db: Db,
  userId: string,
  input: { envelopeId: unknown; amount: number | null; date: unknown; description?: unknown; goalId?: string | null },
) {
  const env = await ownedEnvelope(db, userId, input.envelopeId);
  if (!env.active) throw new EnvelopeError("Enveloppe désactivée.");
  const amount = positiveAmount(input.amount);
  const free = await freeAmount(db, userId);
  if (amount > free) throw new EnvelopeError(`Il n'y a que ${formatFCFA(Math.max(free, 0))} d'argent libre à affecter.`);
  return db.envelopeMovement.create({
    data: { envelopeId: env.id, amount, kind: "AFFECTATION", date: date(input.date), description: text(input.description, 300), goalId: input.goalId ?? null },
  });
}

/** Rend de l'argent d'une enveloppe au solde libre. */
export async function releaseToFree(
  db: Db,
  userId: string,
  input: { envelopeId: unknown; amount: number | null; date: unknown; description?: unknown; goalId?: string | null },
) {
  const env = await ownedEnvelope(db, userId, input.envelopeId);
  const amount = positiveAmount(input.amount);
  const balance = await envelopeBalance(db, env.id);
  if (amount > balance) throw new EnvelopeError(`L'enveloppe ne contient que ${formatFCFA(balance)}.`);
  return db.envelopeMovement.create({
    data: { envelopeId: env.id, amount: -amount, kind: "LIBERATION", date: date(input.date), description: text(input.description, 300), goalId: input.goalId ?? null },
  });
}

/** Transfert entre enveloppes : ni revenu ni dépense, le solde Wallet ne change pas. */
export async function transferBetween(db: Db, userId: string, input: { fromId: unknown; toId: unknown; amount: number | null; date: unknown; description?: unknown }) {
  const from = await ownedEnvelope(db, userId, input.fromId);
  const to = await ownedEnvelope(db, userId, input.toId);
  if (from.id === to.id) throw new EnvelopeError("Choisissez deux enveloppes différentes.");
  if (!to.active) throw new EnvelopeError("Enveloppe de destination désactivée.");
  const amount = positiveAmount(input.amount);
  const balance = await envelopeBalance(db, from.id);
  if (amount > balance) throw new EnvelopeError(`« ${from.name} » ne contient que ${formatFCFA(balance)}.`);
  const d = date(input.date);
  const description = text(input.description, 300) || `Transfert ${from.name} → ${to.name}`;
  await db.$transaction([
    db.envelopeMovement.create({ data: { envelopeId: from.id, amount: -amount, kind: "TRANSFERT", date: d, description } }),
    db.envelopeMovement.create({ data: { envelopeId: to.id, amount, kind: "TRANSFERT", date: d, description } }),
  ]);
}

export async function envelopeHistory(db: Db, userId: string, envelopeId: string) {
  await ownedEnvelope(db, userId, envelopeId);
  return db.envelopeMovement.findMany({
    where: { envelopeId },
    include: {
      transaction: { select: { id: true, description: true } },
      order: { select: { id: true, title: true } },
      goal: { select: { id: true, name: true } },
      reversedBy: { select: { id: true } },
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });
}

// ---------- Profils de répartition ----------

export type RuleInput = { envelopeId: string; mode: "PERCENT" | "FIXED"; value: number };

export async function saveProfile(db: Db, userId: string, input: { id?: string; name: unknown; rules: RuleInput[]; isDefault?: boolean }) {
  const name = text(input.name, 60);
  if (name.length < 2) throw new EnvelopeError("Nom du profil : 2 caractères minimum.");
  const rules = input.rules.filter((r) => r.value > 0);
  const err = validateRules(rules);
  if (err) throw new EnvelopeError(err);
  for (const r of rules) await ownedEnvelope(db, userId, r.envelopeId);
  const dup = await db.allocationProfile.findFirst({ where: { userId, name: { equals: name, mode: "insensitive" }, ...(input.id ? { NOT: { id: input.id } } : {}) } });
  if (dup) throw new EnvelopeError("Un profil porte déjà ce nom.");
  return db.$transaction(async (tx) => {
    let profileId = input.id;
    if (profileId) {
      const p = await tx.allocationProfile.findFirst({ where: { id: profileId, userId } });
      if (!p) throw new EnvelopeError("Profil introuvable.");
      await tx.allocationRule.deleteMany({ where: { profileId } });
      await tx.allocationProfile.update({ where: { id: profileId }, data: { name } });
    } else {
      profileId = (await tx.allocationProfile.create({ data: { userId, name } })).id;
    }
    await tx.allocationRule.createMany({ data: rules.map((r, position) => ({ profileId: profileId!, envelopeId: r.envelopeId, mode: r.mode, value: r.value, position })) });
    if (input.isDefault || !(await tx.allocationProfile.count({ where: { userId, isDefault: true } }))) {
      await tx.allocationProfile.updateMany({ where: { userId }, data: { isDefault: false } });
      await tx.allocationProfile.update({ where: { id: profileId }, data: { isDefault: true } });
    }
    return profileId!;
  });
}

export async function deleteProfile(db: Db, userId: string, id: string) {
  const p = await db.allocationProfile.findFirst({ where: { id, userId } });
  if (!p) throw new EnvelopeError("Profil introuvable.");
  if ((await db.allocationProfile.count({ where: { userId } })) <= 1) throw new EnvelopeError("Gardez au moins un profil.");
  await db.allocationProfile.delete({ where: { id } });
  if (p.isDefault) {
    const next = await db.allocationProfile.findFirst({ where: { userId }, orderBy: { createdAt: "asc" } });
    if (next) await db.allocationProfile.update({ where: { id: next.id }, data: { isDefault: true } });
  }
}

export async function listProfiles(db: Db, userId: string) {
  return db.allocationProfile.findMany({
    where: { userId },
    include: { rules: { orderBy: { position: "asc" }, include: { envelope: { select: { name: true } } } } },
    orderBy: [{ isDefault: "desc" }, { name: "asc" }],
  });
}

// ---------- Assistant de répartition ----------

/** Encaissements du business pas encore répartis (ni refusés), depuis la mise en place des enveloppes. */
export async function pendingReceipts(db: Db, userId: string) {
  const first = await db.envelope.findFirst({ where: { userId }, orderBy: { createdAt: "asc" } });
  if (!first) return [];
  return db.transaction.findMany({
    where: {
      userId,
      kind: "NORMAL",
      direction: "IN",
      reversedBy: null,
      category: { group: "REVENU_PRO" },
      createdAt: { gte: first.createdAt },
      allocations: { none: { status: { in: ["APPLIQUEE", "REFUSEE"] } } },
    },
    include: { category: { select: { name: true } }, order: { select: { id: true, title: true } } },
    orderBy: { date: "asc" },
  });
}

export type Proposal = {
  amount: number;
  transactionId: string | null;
  orderId: string | null;
  orderTitle: string | null;
  profileId: string;
  profileName: string;
  reserve: { amount: number; unpaidCharges: number; alreadyReserved: number } | null;
  lines: { envelopeId: string; name: string; amount: number; reason: string }[];
  free: number;
};

/** Calcule une proposition de répartition pour un encaissement (ou un montant libre). */
export async function buildProposal(
  db: Db,
  userId: string,
  input: { transactionId?: string | null; amount?: number | null; profileId?: string | null },
): Promise<Proposal> {
  const profiles = await listProfiles(db, userId);
  const profile = profiles.find((p) => p.id === input.profileId) ?? profiles.find((p) => p.isDefault) ?? profiles[0];
  if (!profile) throw new EnvelopeError("Mettez d'abord en place les enveloppes.");
  const envelopes = await listEnvelopes(db, userId);
  const names = new Map(envelopes.map((e) => [e.id, e.name]));

  let amount: number;
  let orderId: string | null = null;
  let orderTitle: string | null = null;
  let reserve: Proposal["reserve"] = null;
  let reserveLine: { envelopeId: string; amount: number } | null = null;

  if (input.transactionId) {
    const tx = await db.transaction.findFirst({ where: { id: input.transactionId, userId, kind: "NORMAL", direction: "IN", reversedBy: null } });
    if (!tx) throw new EnvelopeError("Encaissement introuvable ou annulé.");
    amount = tx.amount;
    if (tx.orderId) {
      const order = await getOrder(db, userId, tx.orderId);
      const eng = await engagementsEnvelope(db, userId);
      if (order && eng) {
        orderId = order.id;
        orderTitle = order.title;
        const unpaidCharges = order.chargeLines.reduce((s, l) => s + Math.max(l.planned - l.actual, 0), 0);
        const alreadyReserved = await orderReserve(db, order.id);
        const r = chargeReserve({ amount, agreed: order.agreedPrice, paidAfter: order.money.paid, plannedCharges: order.charges.planned, unpaidCharges, alreadyReserved });
        reserve = { amount: r, unpaidCharges, alreadyReserved };
        if (r > 0) reserveLine = { envelopeId: eng.id, amount: r };
      }
    }
  } else {
    amount = positiveAmount(input.amount ?? null);
  }

  const rules: Rule[] = profile.rules.filter((r) => names.has(r.envelopeId)).map((r) => ({ envelopeId: r.envelopeId, mode: r.mode, value: r.value, position: r.position }));
  const { lines, free } = proposeAllocation({ amount, rules, reserve: reserveLine });
  return {
    amount,
    transactionId: input.transactionId ?? null,
    orderId,
    orderTitle,
    profileId: profile.id,
    profileName: profile.name,
    reserve,
    lines: lines.map((l) => ({ ...l, name: names.get(l.envelopeId) ?? "?" })),
    free,
  };
}

/**
 * Applique une répartition validée (éventuellement ajustée) par le propriétaire.
 * Aucune répartition ne déclenche de paiement : seuls des mouvements internes d'enveloppes sont créés.
 */
export async function applyAllocation(
  db: Db,
  userId: string,
  input: { transactionId?: string | null; amount?: number | null; profileName?: string; lines: { envelopeId: string; amount: number }[]; date: unknown },
) {
  const d = date(input.date);
  let base: number;
  let orderId: string | null = null;
  if (input.transactionId) {
    const tx = await db.transaction.findFirst({ where: { id: input.transactionId, userId, kind: "NORMAL", direction: "IN", reversedBy: null } });
    if (!tx) throw new EnvelopeError("Encaissement introuvable ou annulé.");
    if (await db.allocation.count({ where: { sourceTransactionId: tx.id, status: { in: ["APPLIQUEE", "REFUSEE"] } } })) {
      throw new EnvelopeError("Cet encaissement a déjà été traité.");
    }
    base = tx.amount;
    orderId = tx.orderId;
  } else {
    base = positiveAmount(input.amount ?? null);
  }
  const lines = input.lines.filter((l) => l.amount !== 0);
  for (const l of lines) {
    if (!Number.isSafeInteger(l.amount) || l.amount < 0) throw new EnvelopeError("Les montants répartis doivent être des entiers positifs.");
    const env = await ownedEnvelope(db, userId, l.envelopeId);
    if (!env.active) throw new EnvelopeError(`L'enveloppe « ${env.name} » est désactivée.`);
  }
  const total = lines.reduce((s, l) => s + l.amount, 0);
  if (total > base) throw new EnvelopeError(`Vous répartissez ${formatFCFA(total)} pour ${formatFCFA(base)} reçus.`);
  const free = await freeAmount(db, userId);
  if (total > free) throw new EnvelopeError(`Il n'y a que ${formatFCFA(Math.max(free, 0))} d'argent libre : impossible de répartir ${formatFCFA(total)}.`);
  const eng = await engagementsEnvelope(db, userId);
  const reserved = lines.filter((l) => l.envelopeId === eng?.id).reduce((s, l) => s + l.amount, 0);

  return db.allocation.create({
    data: {
      userId,
      profileName: (input.profileName ?? "").slice(0, 60),
      sourceTransactionId: input.transactionId ?? null,
      baseAmount: base,
      reservedForCharges: orderId ? reserved : 0,
      date: d,
      status: "APPLIQUEE",
      movements: {
        create: lines.map((l) => ({
          envelopeId: l.envelopeId,
          amount: l.amount,
          kind: "REPARTITION" as const,
          date: d,
          description: input.transactionId ? "Répartition d'un encaissement" : "Répartition d'argent libre",
          transactionId: input.transactionId ?? null,
          orderId: orderId && l.envelopeId === eng?.id ? orderId : null,
        })),
      },
    },
  });
}

/** Le propriétaire refuse la proposition : l'encaissement reste en argent libre. */
export async function refuseAllocation(db: Db, userId: string, transactionId: string) {
  const tx = await db.transaction.findFirst({ where: { id: transactionId, userId } });
  if (!tx) throw new EnvelopeError("Encaissement introuvable.");
  if (await db.allocation.count({ where: { sourceTransactionId: tx.id, status: { in: ["APPLIQUEE", "REFUSEE"] } } })) {
    throw new EnvelopeError("Cet encaissement a déjà été traité.");
  }
  return db.allocation.create({ data: { userId, sourceTransactionId: tx.id, baseAmount: tx.amount, date: tx.date, status: "REFUSEE" } });
}

/** Annule une répartition : retire des enveloppes ce qui y avait été mis (dans la limite de leur solde). */
export async function cancelAllocation(db: Db, userId: string, allocationId: string) {
  const a = await db.allocation.findFirst({ where: { id: allocationId, userId }, include: { movements: true } });
  if (!a) throw new EnvelopeError("Répartition introuvable.");
  if (a.status !== "APPLIQUEE") throw new EnvelopeError("Cette répartition n'est pas active.");
  await db.$transaction(async (tx) => {
    for (const m of a.movements) await reverseMovement(tx, m.id, "Annulation de la répartition");
    await tx.allocation.update({ where: { id: a.id }, data: { status: "ANNULEE" } });
  });
}

export async function listAllocations(db: Db, userId: string, take = 20) {
  return db.allocation.findMany({
    where: { userId },
    include: { movements: { include: { envelope: { select: { name: true } } } }, sourceTransaction: { select: { description: true } } },
    orderBy: { createdAt: "desc" },
    take,
  });
}

// ---------- Objectifs ----------

export type GoalInput = { name: unknown; target: number | null; targetDate?: unknown; priority?: number; envelopeId: unknown };

async function goalData(db: Db, userId: string, input: GoalInput) {
  const name = text(input.name, 80);
  if (name.length < 2) throw new EnvelopeError("Nom de l'objectif : 2 caractères minimum.");
  const env = await ownedEnvelope(db, userId, input.envelopeId);
  const targetDate = input.targetDate ? date(input.targetDate) : null;
  const priority = input.priority && [1, 2, 3].includes(input.priority) ? input.priority : 2;
  return { name, target: positiveAmount(input.target, "Montant cible"), targetDate, priority, envelopeId: env.id };
}

export async function createGoal(db: Db, userId: string, input: GoalInput) {
  return db.goal.create({ data: { ...(await goalData(db, userId, input)), userId } });
}

export async function updateGoal(db: Db, userId: string, id: string, input: GoalInput) {
  const g = await db.goal.findFirst({ where: { id, userId } });
  if (!g) throw new EnvelopeError("Objectif introuvable.");
  const data = await goalData(db, userId, input);
  if (data.envelopeId !== g.envelopeId && (await goalSaved(db, id)) !== 0) {
    throw new EnvelopeError("Impossible de changer d'enveloppe : de l'argent est déjà mis de côté pour cet objectif.");
  }
  return db.goal.update({ where: { id }, data });
}

export async function setGoalArchived(db: Db, userId: string, id: string, archived: boolean) {
  const g = await db.goal.findFirst({ where: { id, userId } });
  if (!g) throw new EnvelopeError("Objectif introuvable.");
  return db.goal.update({ where: { id }, data: { archived } });
}

async function goalSaved(db: DbClient, goalId: string) {
  const agg = await db.envelopeMovement.aggregate({ where: { goalId }, _sum: { amount: true } });
  return agg._sum.amount ?? 0;
}

/** Contribution manuelle : de l'argent libre est mis de côté dans l'enveloppe de l'objectif. */
export async function contributeToGoal(db: Db, userId: string, goalId: string, input: { amount: number | null; date: unknown }) {
  const g = await db.goal.findFirst({ where: { id: goalId, userId } });
  if (!g) throw new EnvelopeError("Objectif introuvable.");
  return allocateFree(db, userId, { envelopeId: g.envelopeId, amount: input.amount, date: input.date, description: `Objectif : ${g.name}`, goalId });
}

export async function withdrawFromGoal(db: Db, userId: string, goalId: string, input: { amount: number | null; date: unknown }) {
  const g = await db.goal.findFirst({ where: { id: goalId, userId } });
  if (!g) throw new EnvelopeError("Objectif introuvable.");
  const amount = positiveAmount(input.amount);
  const saved = await goalSaved(db, goalId);
  if (amount > saved) throw new EnvelopeError(`Seulement ${formatFCFA(saved)} mis de côté pour cet objectif.`);
  return releaseToFree(db, userId, { envelopeId: g.envelopeId, amount, date: input.date, description: `Retrait objectif : ${g.name}`, goalId });
}

/** Objectifs avec leur progression (aucune alerte de retard, selon le choix du propriétaire). */
export async function listGoals(db: Db, userId: string, includeArchived = false) {
  const goals = await db.goal.findMany({
    where: { userId, ...(includeArchived ? {} : { archived: false }) },
    include: { envelope: { select: { name: true } } },
    orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
  });
  const sums = await db.envelopeMovement.groupBy({ by: ["goalId"], where: { goalId: { in: goals.map((g) => g.id) } }, _sum: { amount: true } });
  const saved = new Map(sums.map((s) => [s.goalId, s._sum.amount ?? 0]));
  return goals.map((g) => ({ ...g, targetIso: g.targetDate ? fromDbDate(g.targetDate) : null, ...goalProgress(g.target, saved.get(g.id) ?? 0) }));
}

// ---------- Budgets ----------

export type BudgetInput = {
  name: unknown;
  scope: unknown;
  amount: number | null;
  categoryIds: string[];
  startDate?: unknown;
  endDate?: unknown;
  alertPercent?: number;
  carryOver?: boolean;
};

const SCOPE_GROUPS = { PRO: ["DEPENSE_PRO", "AUTRE_SORTIE"], PERSO: ["RETRAIT_PERSO"] } as const;

async function budgetData(db: Db, userId: string, input: BudgetInput) {
  const name = text(input.name, 60);
  if (name.length < 2) throw new EnvelopeError("Nom du budget : 2 caractères minimum.");
  const scope: "PRO" | "PERSO" | null = input.scope === "PERSO" ? "PERSO" : input.scope === "PRO" ? "PRO" : null;
  if (!scope) throw new EnvelopeError("Choisissez budget professionnel ou personnel.");
  if (!input.categoryIds.length) throw new EnvelopeError("Choisissez au moins une catégorie.");
  const cats = await db.category.findMany({ where: { id: { in: input.categoryIds }, userId } });
  if (cats.length !== new Set(input.categoryIds).size) throw new EnvelopeError("Catégorie introuvable.");
  const allowed = SCOPE_GROUPS[scope] as readonly string[];
  const wrong = cats.find((c) => !allowed.includes(c.group));
  if (wrong) {
    throw new EnvelopeError(`« ${wrong.name} » n'est pas une catégorie ${scope === "PRO" ? "professionnelle" : "personnelle"} : budgets pro et perso restent séparés.`);
  }
  const startDate = input.startDate ? date(input.startDate) : null;
  const endDate = input.endDate ? date(input.endDate) : null;
  if ((startDate === null) !== (endDate === null)) throw new EnvelopeError("Indiquez le début et la fin, ou aucun des deux (budget mensuel).");
  if (startDate && endDate && startDate > endDate) throw new EnvelopeError("La fin doit suivre le début.");
  const alertPercent = input.alertPercent ?? 80;
  if (!Number.isInteger(alertPercent) || alertPercent < 1 || alertPercent > 100) throw new EnvelopeError("Seuil d'alerte : entre 1 et 100 %.");
  return {
    data: { name, scope, amount: positiveAmount(input.amount, "Plafond"), startDate, endDate, alertPercent, carryOver: Boolean(input.carryOver) && !startDate },
    categoryIds: [...new Set(input.categoryIds)],
  };
}

export async function createBudget(db: Db, userId: string, input: BudgetInput) {
  const { data, categoryIds } = await budgetData(db, userId, input);
  return db.budget.create({ data: { ...data, userId, categories: { create: categoryIds.map((categoryId) => ({ categoryId })) } } });
}

export async function updateBudget(db: Db, userId: string, id: string, input: BudgetInput) {
  if (!(await db.budget.findFirst({ where: { id, userId } }))) throw new EnvelopeError("Budget introuvable.");
  const { data, categoryIds } = await budgetData(db, userId, input);
  return db.$transaction(async (tx) => {
    await tx.budgetCategory.deleteMany({ where: { budgetId: id } });
    return tx.budget.update({ where: { id }, data: { ...data, categories: { create: categoryIds.map((categoryId) => ({ categoryId })) } } });
  });
}

export async function setBudgetActive(db: Db, userId: string, id: string, active: boolean) {
  if (!(await db.budget.findFirst({ where: { id, userId } }))) throw new EnvelopeError("Budget introuvable.");
  return db.budget.update({ where: { id }, data: { active } });
}

async function consumed(db: Db, userId: string, categoryIds: string[], from: string, to: string) {
  const txs = await db.transaction.findMany({
    where: { userId, categoryId: { in: categoryIds }, date: { gte: toDbDate(from), lte: toDbDate(to) } },
    select: { direction: true, amount: true },
  });
  return netExpense(txs);
}

/** État des budgets à une date : consommé, restant, dépassement, niveau d'alerte. */
export async function budgetReport(db: Db, userId: string, today = todayIso(), includeInactive = false) {
  const budgets = await db.budget.findMany({
    where: { userId, ...(includeInactive ? {} : { active: true }) },
    include: { categories: { include: { category: { select: { id: true, name: true } } } } },
    orderBy: [{ scope: "asc" }, { name: "asc" }],
  });
  const out = [];
  for (const b of budgets) {
    const ids = b.categories.map((c) => c.categoryId);
    let from: string, to: string, label: string, carried = 0;
    if (b.startDate && b.endDate) {
      from = fromDbDate(b.startDate);
      to = fromDbDate(b.endDate);
      label = "période fixe";
    } else {
      const p = buildPeriod("mois", today);
      from = p.from;
      to = p.to;
      label = p.label;
      if (b.carryOver) {
        const prev = buildPeriod("mois", addDays(p.from, -1));
        // Report seulement pour les mois qui suivent la création du budget.
        if (fromDbDate(b.createdAt) <= prev.to) carried = Math.max(b.amount - (await consumed(db, userId, ids, prev.from, prev.to)), 0);
      }
    }
    const c = await consumed(db, userId, ids, from, to);
    out.push({ ...b, from, to, periodLabel: label, carried, ...budgetStatus({ amount: b.amount, consumed: c, alertPercent: b.alertPercent, carried }) });
  }
  return out;
}

export const ENVELOPE_KINDS: EnvelopeKind[] = DEFAULT_ENVELOPES.map((e) => e.kind);
