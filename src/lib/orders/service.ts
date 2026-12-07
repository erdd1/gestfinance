/**
 * Clients, catalogue, commandes, étapes, charges et paiements. Indépendant de Next.js (testable).
 * Tout encaissement ou décaissement passe par une opération du Wallet rattachée : le Wallet reste
 * la seule source de vérité pour l'argent, sans double comptage.
 */
import type { Db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { engagementsEnvelope, withdrawForExpense } from "@/lib/envelopes/effects";
import { scheduleFollowUpsForOrder } from "@/lib/pilotage/followups";
import { MAX_AMOUNT, formatFCFA } from "@/lib/money";
import { isIsoDate, todayIso } from "@/lib/periods";
import {
  REFUND_CODE,
  WalletError,
  fromDbDate,
  toDbDate,
  validateTx,
  type DbClient,
} from "@/lib/wallet/service";
import {
  ACTIVITIES,
  ACTIVITY_LABELS,
  ORDER_STATUS_LABELS,
  STEP_STATUS_LABELS,
  deliveryLate,
  isOpenStatus,
  margins,
  netPaid,
  netSpent,
  orderMoney,
  paymentLate,
  progress,
  stepLate,
  summarizeCharges,
  type Activity,
  type OrderStatus,
  type StepStatus,
} from "./calc";

export class OrderError extends WalletError {}

// ---------- Validation ----------

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().replace(/[ \t]+/g, " ").slice(0, max) : "";
}

function requiredText(value: unknown, label: string, min = 2, max = 120): string {
  const v = text(value, max);
  if (v.length < min) throw new OrderError(`${label} : ${min} caractères minimum.`);
  return v;
}

function optionalDate(value: unknown, label: string): Date | null {
  if (value === null || value === undefined || value === "") return null;
  if (!isIsoDate(value)) throw new OrderError(`${label} : date invalide.`);
  return toDbDate(value);
}

function requiredDate(value: unknown, label: string): Date {
  const d = optionalDate(value, label);
  if (!d) throw new OrderError(`${label} : date obligatoire.`);
  return d;
}

function amountOrNull(value: number | null | undefined, label: string, allowZero = true): number | null {
  if (value === null || value === undefined) return null;
  if (!Number.isSafeInteger(value) || value < 0 || (!allowZero && value === 0) || value > MAX_AMOUNT) {
    throw new OrderError(`${label} : montant invalide.`);
  }
  return value;
}

function requiredAmount(value: number | null | undefined, label: string, allowZero = true): number {
  const v = amountOrNull(value, label, allowZero);
  if (v === null) throw new OrderError(`${label} : montant obligatoire.`);
  return v;
}

function activity(value: unknown): Activity {
  if (typeof value === "string" && (ACTIVITIES as string[]).includes(value)) return value as Activity;
  throw new OrderError("Choisissez une activité.");
}

const ORDER_STATUSES = Object.keys(ORDER_STATUS_LABELS) as OrderStatus[];
const STEP_STATUSES = Object.keys(STEP_STATUS_LABELS) as StepStatus[];

function orderStatus(value: unknown): OrderStatus {
  if (typeof value === "string" && (ORDER_STATUSES as string[]).includes(value)) return value as OrderStatus;
  throw new OrderError("Statut de commande invalide.");
}

function stepStatus(value: unknown): StepStatus {
  if (typeof value === "string" && (STEP_STATUSES as string[]).includes(value)) return value as StepStatus;
  throw new OrderError("Statut d'étape invalide.");
}

const iso = (d: Date | null) => (d ? fromDbDate(d) : null);

// ---------- Clients ----------

export type ClientInput = {
  name: unknown;
  kind?: unknown;
  phone?: unknown;
  whatsapp?: unknown;
  email?: unknown;
  address?: unknown;
  firstContactDate?: unknown;
  source?: unknown;
  status?: unknown;
  preferences?: unknown;
  notes?: unknown;
};

function clientData(input: ClientInput) {
  const email = text(input.email, 200);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new OrderError("Adresse e-mail invalide.");
  const status = input.status === "CLIENT" || input.status === "INACTIF" ? input.status : "PROSPECT";
  return {
    name: requiredText(input.name, "Nom"),
    kind: input.kind === "ENTREPRISE" ? ("ENTREPRISE" as const) : ("PARTICULIER" as const),
    phone: text(input.phone, 40),
    whatsapp: text(input.whatsapp, 40),
    email,
    address: text(input.address, 300),
    firstContactDate: optionalDate(input.firstContactDate, "Premier contact"),
    source: text(input.source, 120),
    status: status as "PROSPECT" | "CLIENT" | "INACTIF",
    preferences: text(input.preferences, 1000),
    notes: text(input.notes, 2000),
  };
}

export async function createClient(db: DbClient, userId: string, input: ClientInput) {
  return db.client.create({ data: { ...clientData(input), userId } });
}

export async function updateClient(db: Db, userId: string, id: string, input: ClientInput) {
  await ownedClient(db, userId, id);
  return db.client.update({ where: { id }, data: clientData(input) });
}

export async function setClientArchived(db: Db, userId: string, id: string, archived: boolean) {
  await ownedClient(db, userId, id);
  return db.client.update({ where: { id }, data: { archived } });
}

async function ownedClient(db: DbClient, userId: string, id: string) {
  const c = await db.client.findFirst({ where: { id, userId } });
  if (!c) throw new OrderError("Client introuvable.");
  return c;
}

/** Recherche par nom ou par numéro (les espaces et signes du numéro sont ignorés). */
export async function searchClients(db: Db, userId: string, q: string, includeArchived = false) {
  const query = q.trim();
  const digits = query.replace(/\D/g, "");
  const clients = await db.client.findMany({
    where: { userId, ...(includeArchived ? {} : { archived: false }) },
    orderBy: { name: "asc" },
  });
  if (!query) return clients;
  const lower = query.toLowerCase();
  return clients.filter(
    (c) =>
      c.name.toLowerCase().includes(lower) ||
      (digits.length >= 3 && (c.phone.replace(/\D/g, "").includes(digits) || c.whatsapp.replace(/\D/g, "").includes(digits))),
  );
}

// ---------- Catalogue ----------

export type CatalogInput = {
  name: unknown;
  description?: unknown;
  activity: unknown;
  indicativePrice?: number | null;
  estimatedCost?: number | null;
  stepTemplate?: unknown;
};

function catalogData(input: CatalogInput) {
  const steps =
    typeof input.stepTemplate === "string"
      ? input.stepTemplate.split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 30).map((l) => l.slice(0, 120))
      : [];
  return {
    name: requiredText(input.name, "Nom"),
    description: text(input.description, 1000),
    activity: activity(input.activity),
    indicativePrice: amountOrNull(input.indicativePrice, "Prix indicatif"),
    estimatedCost: amountOrNull(input.estimatedCost, "Coût estimé"),
    stepTemplate: steps,
  };
}

export async function createCatalogItem(db: Db, userId: string, input: CatalogInput) {
  const data = catalogData(input);
  if (await db.catalogItem.findFirst({ where: { userId, name: { equals: data.name, mode: "insensitive" } } })) {
    throw new OrderError("Un élément du catalogue porte déjà ce nom.");
  }
  return db.catalogItem.create({ data: { ...data, userId } });
}

export async function updateCatalogItem(db: Db, userId: string, id: string, input: CatalogInput) {
  const item = await db.catalogItem.findFirst({ where: { id, userId } });
  if (!item) throw new OrderError("Élément introuvable.");
  const data = catalogData(input);
  if (await db.catalogItem.findFirst({ where: { userId, name: { equals: data.name, mode: "insensitive" }, NOT: { id } } })) {
    throw new OrderError("Un élément du catalogue porte déjà ce nom.");
  }
  return db.catalogItem.update({ where: { id }, data });
}

export async function setCatalogItemActive(db: Db, userId: string, id: string, active: boolean) {
  const item = await db.catalogItem.findFirst({ where: { id, userId } });
  if (!item) throw new OrderError("Élément introuvable.");
  return db.catalogItem.update({ where: { id }, data: { active } });
}

// ---------- Commandes ----------

export type OrderInput = {
  clientId: unknown;
  activity: unknown;
  catalogItemId?: unknown;
  title: unknown;
  description?: unknown;
  orderDate: unknown;
  agreedPrice: number | null;
  dueDate?: unknown;
  paymentDueDate?: unknown;
  status?: unknown;
  notes?: unknown;
};

async function event(db: DbClient, orderId: string, detail: string) {
  await db.orderEvent.create({ data: { orderId, detail: detail.slice(0, 500) } });
}

async function ownedOrder(db: DbClient, userId: string, id: string) {
  const order = await db.order.findFirst({ where: { id, userId } });
  if (!order) throw new OrderError("Commande introuvable.");
  return order;
}

/** Crée une commande ; reprend le modèle d'étapes de l'élément du catalogue choisi. */
export async function createOrder(db: DbClient, userId: string, input: OrderInput) {
  if (typeof input.clientId !== "string") throw new OrderError("Choisissez un client.");
  await ownedClient(db, userId, input.clientId);
  let catalogItem = null;
  if (typeof input.catalogItemId === "string" && input.catalogItemId) {
    catalogItem = await db.catalogItem.findFirst({ where: { id: input.catalogItemId, userId } });
    if (!catalogItem) throw new OrderError("Élément du catalogue introuvable.");
  }
  const status = input.status ? orderStatus(input.status) : "EN_ATTENTE";
  const orderDate = requiredDate(input.orderDate, "Date de commande");
  const order = await db.order.create({
    data: {
      userId,
      clientId: input.clientId,
      catalogItemId: catalogItem?.id ?? null,
      activity: activity(input.activity),
      title: requiredText(input.title, "Intitulé", 2, 150),
      description: text(input.description, 2000),
      orderDate,
      agreedPrice: requiredAmount(input.agreedPrice, "Montant convenu"),
      dueDate: optionalDate(input.dueDate, "Livraison prévue"),
      paymentDueDate: optionalDate(input.paymentDueDate, "Échéance de paiement"),
      status,
      deliveredAt: status === "TERMINEE" ? orderDate : null,
      notes: text(input.notes, 2000),
      steps: catalogItem?.stepTemplate.length
        ? { create: catalogItem.stepTemplate.map((title, position) => ({ title, position })) }
        : undefined,
    },
  });
  // Un client qui passe commande n'est plus un simple prospect.
  if (status !== "DEVIS") {
    await db.client.updateMany({ where: { id: input.clientId, status: "PROSPECT" }, data: { status: "CLIENT" } });
  }
  await event(db, order.id, `Commande créée : ${formatFCFA(order.agreedPrice)}, statut « ${ORDER_STATUS_LABELS[status]} »`);
  // Livrée dès la création (vente directe) : le calendrier de suivi client démarre.
  if (status === "TERMINEE") await scheduleFollowUpsForOrder(db, userId, order.id);
  return order;
}

/** Modifie une commande ; chaque changement de prix, délai ou statut est tracé dans l'historique. */
export async function updateOrder(db: Db, userId: string, id: string, input: Omit<OrderInput, "clientId" | "catalogItemId">) {
  const before = await ownedOrder(db, userId, id);
  const status = orderStatus(input.status ?? before.status);
  const data = {
    activity: activity(input.activity),
    title: requiredText(input.title, "Intitulé", 2, 150),
    description: text(input.description, 2000),
    orderDate: requiredDate(input.orderDate, "Date de commande"),
    agreedPrice: requiredAmount(input.agreedPrice, "Montant convenu"),
    dueDate: optionalDate(input.dueDate, "Livraison prévue"),
    paymentDueDate: optionalDate(input.paymentDueDate, "Échéance de paiement"),
    status,
    deliveredAt: status === "TERMINEE" ? (before.deliveredAt ?? toDbDate(todayIso())) : null,
    notes: text(input.notes, 2000),
  };
  const changes: string[] = [];
  if (data.agreedPrice !== before.agreedPrice) {
    changes.push(`Prix : ${formatFCFA(before.agreedPrice)} → ${formatFCFA(data.agreedPrice)}`);
  }
  if (iso(data.dueDate) !== iso(before.dueDate)) changes.push(`Livraison prévue : ${iso(before.dueDate) ?? "—"} → ${iso(data.dueDate) ?? "—"}`);
  if (iso(data.paymentDueDate) !== iso(before.paymentDueDate)) {
    changes.push(`Échéance de paiement : ${iso(before.paymentDueDate) ?? "—"} → ${iso(data.paymentDueDate) ?? "—"}`);
  }
  if (status !== before.status) changes.push(`Statut : ${ORDER_STATUS_LABELS[before.status]} → ${ORDER_STATUS_LABELS[status]}`);
  if (data.activity !== before.activity) changes.push(`Activité : ${ACTIVITY_LABELS[before.activity]} → ${ACTIVITY_LABELS[data.activity]}`);
  if (data.title !== before.title) changes.push(`Intitulé : « ${before.title} » → « ${data.title} »`);
  const updated = await db.order.update({ where: { id }, data });
  if (changes.length) await event(db, id, changes.join(" · "));
  // Clôture de la prestation : déclenche le calendrier de suivi client.
  if (status === "TERMINEE" && before.status !== "TERMINEE") await scheduleFollowUpsForOrder(db, userId, id);
  return updated;
}

// ---------- Étapes ----------

export type StepInput = { title: unknown; description?: unknown; startDate?: unknown; dueDate?: unknown; status?: unknown; notes?: unknown };

export async function addStep(db: Db, userId: string, orderId: string, input: StepInput) {
  await ownedOrder(db, userId, orderId);
  const last = await db.orderStep.findFirst({ where: { orderId }, orderBy: { position: "desc" } });
  const step = await db.orderStep.create({
    data: {
      orderId,
      position: (last?.position ?? -1) + 1,
      title: requiredText(input.title, "Titre de l'étape", 2, 120),
      description: text(input.description, 1000),
      startDate: optionalDate(input.startDate, "Début"),
      dueDate: optionalDate(input.dueDate, "Échéance"),
      status: input.status ? stepStatus(input.status) : "A_FAIRE",
      notes: text(input.notes, 1000),
    },
  });
  await event(db, orderId, `Étape ajoutée : « ${step.title} »`);
  return step;
}

async function ownedStep(db: Db, userId: string, stepId: string) {
  const step = await db.orderStep.findFirst({ where: { id: stepId, order: { userId } } });
  if (!step) throw new OrderError("Étape introuvable.");
  return step;
}

export async function updateStep(db: Db, userId: string, stepId: string, input: StepInput) {
  const before = await ownedStep(db, userId, stepId);
  const data = {
    title: requiredText(input.title, "Titre de l'étape", 2, 120),
    description: text(input.description, 1000),
    startDate: optionalDate(input.startDate, "Début"),
    dueDate: optionalDate(input.dueDate, "Échéance"),
    status: stepStatus(input.status ?? before.status),
    notes: text(input.notes, 1000),
  };
  const changes: string[] = [];
  if (data.status !== before.status) changes.push(`${STEP_STATUS_LABELS[before.status]} → ${STEP_STATUS_LABELS[data.status]}`);
  if (iso(data.dueDate) !== iso(before.dueDate)) changes.push(`échéance ${iso(before.dueDate) ?? "—"} → ${iso(data.dueDate) ?? "—"}`);
  if (data.title !== before.title) changes.push(`renommée « ${data.title} »`);
  const step = await db.orderStep.update({ where: { id: stepId }, data });
  if (changes.length) await event(db, before.orderId, `Étape « ${before.title} » : ${changes.join(", ")}`);
  return step;
}

export async function setStepStatus(db: Db, userId: string, stepId: string, status: unknown) {
  const before = await ownedStep(db, userId, stepId);
  const next = stepStatus(status);
  if (next === before.status) return before;
  const step = await db.orderStep.update({ where: { id: stepId }, data: { status: next } });
  await event(db, before.orderId, `Étape « ${before.title} » : ${STEP_STATUS_LABELS[before.status]} → ${STEP_STATUS_LABELS[next]}`);
  return step;
}

/** Déplace une étape d'un cran vers le haut ou le bas. */
export async function moveStep(db: Db, userId: string, stepId: string, direction: "up" | "down") {
  const step = await ownedStep(db, userId, stepId);
  const steps = await db.orderStep.findMany({ where: { orderId: step.orderId }, orderBy: { position: "asc" } });
  const i = steps.findIndex((s) => s.id === stepId);
  const j = direction === "up" ? i - 1 : i + 1;
  if (j < 0 || j >= steps.length) return;
  [steps[i], steps[j]] = [steps[j], steps[i]];
  await db.$transaction(steps.map((s, position) => db.orderStep.update({ where: { id: s.id }, data: { position } })));
}

export async function deleteStep(db: Db, userId: string, stepId: string) {
  const step = await ownedStep(db, userId, stepId);
  await db.orderStep.delete({ where: { id: stepId } });
  await event(db, step.orderId, `Étape supprimée : « ${step.title} »`);
}

// ---------- Charges ----------

export type ChargeInput = { label: unknown; categoryId: unknown; plannedAmount: number | null; comment?: unknown; unplanned?: boolean };

async function expenseCategory(db: DbClient, userId: string, categoryId: unknown) {
  if (typeof categoryId !== "string" || !categoryId) throw new OrderError("Choisissez une catégorie de dépense.");
  const cat = await db.category.findFirst({ where: { id: categoryId, userId } });
  if (!cat || cat.direction !== "OUT" || cat.code === REFUND_CODE) throw new OrderError("Catégorie de dépense invalide.");
  return cat;
}

export async function addCharge(db: DbClient, userId: string, orderId: string, input: ChargeInput) {
  await ownedOrder(db, userId, orderId);
  const cat = await expenseCategory(db, userId, input.categoryId);
  const charge = await db.orderCharge.create({
    data: {
      orderId,
      label: requiredText(input.label, "Libellé", 2, 120),
      categoryId: cat.id,
      plannedAmount: requiredAmount(input.plannedAmount, "Montant prévu"),
      comment: text(input.comment, 500),
      unplanned: Boolean(input.unplanned),
    },
  });
  await event(
    db,
    orderId,
    `${charge.unplanned ? "Charge imprévue" : "Charge prévue"} : ${charge.label} (${formatFCFA(charge.plannedAmount)})`,
  );
  return charge;
}

async function ownedCharge(db: DbClient, userId: string, chargeId: string) {
  const charge = await db.orderCharge.findFirst({ where: { id: chargeId, order: { userId } } });
  if (!charge) throw new OrderError("Ligne de charge introuvable.");
  return charge;
}

export async function updateChargePlan(db: Db, userId: string, chargeId: string, input: ChargeInput) {
  const before = await ownedCharge(db, userId, chargeId);
  const cat = await expenseCategory(db, userId, input.categoryId);
  const planned = requiredAmount(input.plannedAmount, "Montant prévu");
  const charge = await db.orderCharge.update({
    where: { id: chargeId },
    data: { label: requiredText(input.label, "Libellé", 2, 120), categoryId: cat.id, plannedAmount: planned, comment: text(input.comment, 500) },
  });
  if (planned !== before.plannedAmount) {
    await event(db, before.orderId, `Budget de « ${charge.label} » : ${formatFCFA(before.plannedAmount)} → ${formatFCFA(planned)}`);
  }
  return charge;
}

/** Supprime une ligne de charge uniquement si aucune dépense n'y est rattachée. */
export async function deleteCharge(db: Db, userId: string, chargeId: string) {
  const charge = await ownedCharge(db, userId, chargeId);
  if (await db.transaction.count({ where: { orderChargeId: chargeId } })) {
    throw new OrderError("Des dépenses sont rattachées à cette charge : annulez-les d'abord.");
  }
  await db.orderCharge.delete({ where: { id: chargeId } });
  await event(db, charge.orderId, `Charge supprimée : ${charge.label}`);
}

/** Enregistre une dépense réelle pour une charge : crée la sortie Wallet rattachée (pas de double comptage). */
export async function payCharge(
  db: DbClient,
  userId: string,
  chargeId: string,
  input: { amount: number | null; date: unknown; description?: unknown },
) {
  const charge = await ownedCharge(db, userId, chargeId);
  const data = await validateTx(db, userId, {
    direction: "OUT",
    amount: input.amount,
    date: input.date,
    categoryId: charge.categoryId,
    description: text(input.description, 300) || charge.label,
  });
  const tx = await db.transaction.create({ data: { ...data, userId, kind: "NORMAL", orderChargeId: chargeId } });
  // La dépense est d'abord payée avec l'argent réservé pour cette commande (enveloppe « charges / engagements »).
  const eng = await engagementsEnvelope(db, userId);
  const fromReserve = eng
    ? await withdrawForExpense(db, userId, {
        envelopeId: eng.id,
        transactionId: tx.id,
        amount: tx.amount,
        date: tx.date,
        description: `Charge payée : ${charge.label}`,
        orderId: charge.orderId,
        maxFromOrderReserve: true,
      })
    : 0;
  await event(
    db,
    charge.orderId,
    `Dépense payée : ${charge.label}, ${formatFCFA(tx.amount)}${fromReserve ? ` (dont ${formatFCFA(fromReserve)} pris sur la réserve)` : ""}`,
  );
  return tx;
}

// ---------- Paiements clients ----------

/** Enregistre un paiement (acompte, solde, commission reçue) : le Wallet augmente du montant reçu. */
export async function recordPayment(
  db: DbClient,
  userId: string,
  orderId: string,
  input: { amount: number | null; date: unknown; categoryId: unknown; description?: unknown },
) {
  const order = await ownedOrder(db, userId, orderId);
  if (order.status === "ANNULEE") throw new OrderError("Cette commande est annulée.");
  const cat = typeof input.categoryId === "string" ? await db.category.findFirst({ where: { id: input.categoryId, userId } }) : null;
  if (!cat || cat.group !== "REVENU_PRO" || cat.direction !== "IN") throw new OrderError("Choisissez une catégorie de revenu du business.");
  const data = await validateTx(db, userId, {
    direction: "IN",
    amount: input.amount,
    date: input.date,
    categoryId: cat.id,
    description: text(input.description, 300) || `Paiement — ${order.title}`,
  });
  const tx = await db.transaction.create({ data: { ...data, userId, kind: "NORMAL", orderId } });
  await event(db, orderId, `Paiement reçu : ${formatFCFA(tx.amount)}`);
  return tx;
}

/** Rembourse un client (sortie rattachée à la commande) ; jamais plus que ce qui a été encaissé. */
export async function refundPayment(
  db: Db,
  userId: string,
  orderId: string,
  input: { amount: number | null; date: unknown; description?: unknown },
) {
  await ownedOrder(db, userId, orderId);
  const cat = await db.category.findFirst({ where: { userId, code: REFUND_CODE } });
  if (!cat) throw new OrderError("Catégorie de remboursement manquante.");
  const paid = netPaid(await db.transaction.findMany({ where: { orderId }, select: { direction: true, amount: true } }));
  if (input.amount !== null && input.amount > paid) {
    throw new OrderError(`Remboursement supérieur à l'encaissé (${formatFCFA(paid)}).`);
  }
  const data = await validateTx(
    db,
    userId,
    { direction: "OUT", amount: input.amount, date: input.date, categoryId: cat.id, description: text(input.description, 300) || "Remboursement client" },
    { allowRefund: true },
  );
  const tx = await db.transaction.create({ data: { ...data, userId, kind: "NORMAL", orderId } });
  await event(db, orderId, `Remboursement : ${formatFCFA(tx.amount)}`);
  return tx;
}

// ---------- Saisies rapides : vente directe et commission ----------

export type QuickSaleInput = {
  clientId: unknown;
  title: unknown;
  date: unknown;
  price: number | null;
  /** Coût d'achat du produit (facultatif) : enregistré comme charge payée. */
  cost?: number | null;
  costCategoryId?: unknown;
  /** Montant reçu maintenant (facultatif). */
  received?: number | null;
  revenueCategoryId: unknown;
  paymentDueDate?: unknown;
};

/** Vente directe sans stock : commande livrée + coût éventuel + paiement éventuel, en une seule transaction. */
export async function quickSale(db: Db, userId: string, input: QuickSaleInput) {
  return db.$transaction((tx) => quickSaleIn(tx, userId, input));
}

/** Variante à utiliser dans une transaction déjà ouverte. */
export async function quickSaleIn(tx: DbClient, userId: string, input: QuickSaleInput) {
  {
    const order = await createOrder(tx, userId, {
      clientId: input.clientId,
      activity: "VENTE_PRODUIT",
      title: input.title,
      orderDate: input.date,
      agreedPrice: input.price,
      paymentDueDate: input.paymentDueDate,
      status: "TERMINEE",
    });
    if (input.cost) {
      const charge = await addCharge(tx, userId, order.id, { label: "Coût d'achat", categoryId: input.costCategoryId, plannedAmount: input.cost });
      await payCharge(tx, userId, charge.id, { amount: input.cost, date: input.date });
    }
    if (input.received) {
      await recordPayment(tx, userId, order.id, { amount: input.received, date: input.date, categoryId: input.revenueCategoryId });
    }
    return order;
  }
}

export type CommissionInput = {
  clientId: unknown;
  title: unknown;
  date: unknown;
  expected: number | null;
  received?: number | null;
  revenueCategoryId: unknown;
};

/** Commission de mise en relation : seule la commission est suivie, pas la vente entre les tiers. */
export async function recordCommission(db: Db, userId: string, input: CommissionInput) {
  return db.$transaction((tx) => recordCommissionIn(tx, userId, input));
}

export async function recordCommissionIn(tx: DbClient, userId: string, input: CommissionInput) {
  {
    const order = await createOrder(tx, userId, {
      clientId: input.clientId,
      activity: "COMMISSION",
      title: input.title,
      orderDate: input.date,
      agreedPrice: input.expected,
      status: "TERMINEE",
    });
    if (input.received) {
      await recordPayment(tx, userId, order.id, { amount: input.received, date: input.date, categoryId: input.revenueCategoryId });
    }
    return order;
  }
}

// ---------- Lectures et indicateurs ----------

const orderInclude = {
  client: { select: { id: true, name: true } },
  steps: { orderBy: { position: "asc" as const } },
  transactions: { select: { id: true, direction: true, amount: true, date: true, kind: true, description: true, createdAt: true, reversedBy: { select: { id: true } }, category: { select: { name: true } } }, orderBy: { date: "asc" as const } },
  charges: {
    orderBy: { createdAt: "asc" as const },
    include: {
      category: { select: { id: true, name: true } },
      transactions: { select: { id: true, direction: true, amount: true, date: true, kind: true, description: true, reversedBy: { select: { id: true } } }, orderBy: { date: "asc" as const } },
    },
  },
};

type OrderRow = Awaited<ReturnType<typeof loadOrders>>[number];

function loadOrders(db: Db, where: Prisma.OrderWhereInput) {
  return db.order.findMany({ where, include: orderInclude, orderBy: [{ orderDate: "desc" }, { createdAt: "desc" }] });
}

/** Calcule les indicateurs d'une commande à partir des opérations Wallet rattachées. */
export function computeOrder(o: OrderRow, today: string) {
  const paid = netPaid(o.transactions);
  const money = orderMoney(o.agreedPrice, paid, o.status);
  const chargeLines = o.charges.map((c) => ({ ...c, actual: netSpent(c.transactions), planned: c.plannedAmount }));
  const charges = summarizeCharges(chargeLines);
  const steps = o.steps.map((s) => ({ ...s, dueIso: iso(s.dueDate), late: stepLate({ status: s.status, dueDate: iso(s.dueDate) }, today) }));
  return {
    ...o,
    orderDateIso: fromDbDate(o.orderDate),
    dueIso: iso(o.dueDate),
    paymentDueIso: iso(o.paymentDueDate),
    money,
    chargeLines,
    charges,
    margins: margins(o.agreedPrice, paid, charges),
    progress: progress(o.steps),
    steps,
    lateSteps: steps.filter((s) => s.late).length,
    deliveryLate: deliveryLate({ status: o.status, dueDate: iso(o.dueDate) }, today),
    paymentLate: paymentLate(money, iso(o.paymentDueDate), today),
  };
}

export type ComputedOrder = ReturnType<typeof computeOrder>;

export async function listOrders(
  db: Db,
  userId: string,
  filter: { status?: OrderStatus | "OUVERTES"; activity?: Activity; clientId?: string } = {},
  today = todayIso(),
) {
  const rows = await loadOrders(db, {
    userId,
    ...(filter.status === "OUVERTES"
      ? { status: { in: ["EN_ATTENTE", "EN_COURS", "EN_PAUSE"] } }
      : filter.status
        ? { status: filter.status }
        : {}),
    ...(filter.activity ? { activity: filter.activity } : {}),
    ...(filter.clientId ? { clientId: filter.clientId } : {}),
  });
  return rows.map((o) => computeOrder(o, today));
}

export async function getOrder(db: Db, userId: string, id: string, today = todayIso()) {
  const rows = await loadOrders(db, { id, userId });
  if (!rows[0]) return null;
  const events = await db.orderEvent.findMany({ where: { orderId: id }, orderBy: { createdAt: "desc" } });
  return { ...computeOrder(rows[0], today), events };
}

export type Receivables = {
  /** Total restant dû par les clients. */
  total: number;
  overdueTotal: number;
  overdueCount: number;
  openOrders: number;
  lateDeliveries: number;
  lateSteps: number;
  overBudgetOrders: number;
};

/** Créances clients, retards et commandes en cours, sur l'ensemble des commandes. */
export function receivables(orders: ComputedOrder[]): Receivables {
  let total = 0, overdueTotal = 0, overdueCount = 0, openOrders = 0, lateDeliveries = 0, lateSteps = 0, overBudgetOrders = 0;
  for (const o of orders) {
    total += o.money.remaining;
    if (o.paymentLate) {
      overdueTotal += o.money.remaining;
      overdueCount++;
    }
    if (isOpenStatus(o.status)) openOrders++;
    if (o.deliveryLate) lateDeliveries++;
    if (isOpenStatus(o.status)) lateSteps += o.lateSteps;
    if (o.charges.overBudget) overBudgetOrders++;
  }
  return { total, overdueTotal, overdueCount, openOrders, lateDeliveries, lateSteps, overBudgetOrders };
}

export function clientTotals(orders: ComputedOrder[]) {
  const billable = orders.filter((o) => o.status !== "ANNULEE" && o.status !== "DEVIS");
  return {
    billed: billable.reduce((s, o) => s + o.agreedPrice, 0),
    paid: orders.reduce((s, o) => s + o.money.paid, 0),
    remaining: orders.reduce((s, o) => s + o.money.remaining, 0),
    overdue: orders.filter((o) => o.paymentLate).length,
  };
}

export type ActivityRow = { activity: Activity | null; revenue: number; directCosts: number; margin: number };

/**
 * Par activité, sur une période (vision trésorerie) : revenus du business encaissés
 * et charges directes payées. Les opérations non rattachées à une commande sont regroupées à part.
 */
export async function activityBreakdown(db: Db, userId: string, from: string, to: string): Promise<ActivityRow[]> {
  const txs = await db.transaction.findMany({
    where: { userId, date: { gte: toDbDate(from), lte: toDbDate(to) } },
    select: {
      direction: true,
      amount: true,
      category: { select: { group: true } },
      order: { select: { activity: true } },
      orderCharge: { select: { order: { select: { activity: true } } } },
    },
  });
  const rows = new Map<Activity | null, ActivityRow>();
  const row = (a: Activity | null) => {
    if (!rows.has(a)) rows.set(a, { activity: a, revenue: 0, directCosts: 0, margin: 0 });
    return rows.get(a)!;
  };
  for (const t of txs) {
    if (t.category.group === "REVENU_PRO") {
      row(t.order?.activity ?? null).revenue += t.direction === "IN" ? t.amount : -t.amount;
    } else if (t.orderCharge) {
      row(t.orderCharge.order.activity).directCosts += t.direction === "OUT" ? t.amount : -t.amount;
    }
  }
  for (const r of rows.values()) r.margin = r.revenue - r.directCosts;
  return [...rows.values()]
    .filter((r) => r.revenue !== 0 || r.directCosts !== 0)
    .sort((a, b) => (a.activity === null ? 1 : b.activity === null ? -1 : ACTIVITIES.indexOf(a.activity) - ACTIVITIES.indexOf(b.activity)));
}
