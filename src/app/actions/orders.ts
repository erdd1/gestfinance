"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { parseAmount } from "@/lib/money";
import { WalletError, type DbClient } from "@/lib/wallet/service";
import {
  addCharge,
  addStep,
  createCatalogItem,
  createClient,
  createOrder,
  deleteCharge,
  deleteStep,
  moveStep,
  payCharge,
  quickSaleIn,
  recordCommissionIn,
  recordPayment,
  refundPayment,
  setCatalogItemActive,
  setClientArchived,
  setStepStatus,
  updateCatalogItem,
  updateChargePlan,
  updateClient,
  updateOrder,
  updateStep,
} from "@/lib/orders/service";
import type { FormState } from "@/components/form";

async function run(fn: () => Promise<unknown>): Promise<FormState> {
  try {
    await fn();
    return undefined;
  } catch (e) {
    if (e instanceof WalletError) return { error: e.message };
    throw e;
  }
}

const f = (fd: FormData, name: string) => String(fd.get(name) ?? "");
/** Montant facultatif : vide → null ; saisie invalide → NaN (refusée par la validation). */
const optAmount = (fd: FormData, name: string): number | null => {
  const raw = f(fd, name).trim();
  if (!raw) return null;
  if (/^0+$/.test(raw)) return 0;
  return parseAmount(raw) ?? Number.NaN;
};
const amount0 = (fd: FormData, name: string): number | null => {
  const raw = f(fd, name).trim();
  return /^0+$/.test(raw) ? 0 : parseAmount(raw);
};

function refresh() {
  revalidatePath("/", "layout");
}

function clientFields(fd: FormData) {
  return {
    name: fd.get("name"),
    kind: fd.get("kind"),
    phone: fd.get("phone"),
    whatsapp: fd.get("whatsapp"),
    email: fd.get("email"),
    address: fd.get("address"),
    firstContactDate: fd.get("firstContactDate"),
    source: fd.get("source"),
    status: fd.get("status"),
    preferences: fd.get("preferences"),
    notes: fd.get("notes"),
  };
}

// ---------- Clients ----------

export async function createClientAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  let id = "";
  const r = await run(async () => {
    id = (await createClient(prisma, userId, clientFields(fd))).id;
  });
  if (r?.error) return r;
  refresh();
  redirect(`/clients/${id}`);
}

export async function updateClientAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const r = await run(() => updateClient(prisma, userId, f(fd, "id"), clientFields(fd)));
  if (r?.error) return r;
  refresh();
  return { ok: "Fiche client enregistrée." };
}

export async function archiveClientAction(fd: FormData) {
  const { userId } = await requireUser();
  await setClientArchived(prisma, userId, f(fd, "id"), f(fd, "archived") === "true");
  refresh();
}

// ---------- Catalogue ----------

function catalogFields(fd: FormData) {
  return {
    name: fd.get("name"),
    description: fd.get("description"),
    activity: fd.get("activity"),
    indicativePrice: optAmount(fd, "indicativePrice"),
    estimatedCost: optAmount(fd, "estimatedCost"),
    stepTemplate: fd.get("stepTemplate"),
  };
}

export async function saveCatalogItemAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const id = f(fd, "id");
  const r = await run(() => (id ? updateCatalogItem(prisma, userId, id, catalogFields(fd)) : createCatalogItem(prisma, userId, catalogFields(fd))));
  if (r?.error) return r;
  refresh();
  return { ok: id ? "Élément mis à jour." : "Élément ajouté au catalogue." };
}

export async function toggleCatalogItemAction(fd: FormData) {
  const { userId } = await requireUser();
  await setCatalogItemActive(prisma, userId, f(fd, "id"), f(fd, "active") === "true");
  refresh();
}

// ---------- Commandes ----------

/** Le client est choisi dans la liste, ou créé à la volée (nom + téléphone). */
async function resolveClient(userId: string, fd: FormData, tx: DbClient) {
  if (f(fd, "clientId") === "__nouveau") {
    return (await createClient(tx, userId, { name: fd.get("newClientName"), phone: fd.get("newClientPhone") })).id;
  }
  return f(fd, "clientId");
}

export async function createOrderAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const kind = f(fd, "kind");
  let id = "";
  const r = await run(async () => {
    // Le client créé à la volée et la commande sont enregistrés ensemble, ou pas du tout.
    await prisma.$transaction(async (tx) => {
      const clientId = await resolveClient(userId, fd, tx);
      if (kind === "vente") {
        const order = await quickSaleIn(tx, userId, {
          clientId,
          title: fd.get("title"),
          date: fd.get("orderDate"),
          price: parseAmount(f(fd, "agreedPrice")),
          cost: optAmount(fd, "cost"),
          costCategoryId: fd.get("costCategoryId"),
          received: optAmount(fd, "received"),
          revenueCategoryId: fd.get("revenueCategoryId"),
          paymentDueDate: fd.get("paymentDueDate"),
        });
        id = order.id;
      } else if (kind === "commission") {
        const order = await recordCommissionIn(tx, userId, {
          clientId,
          title: fd.get("title"),
          date: fd.get("orderDate"),
          expected: parseAmount(f(fd, "agreedPrice")),
          received: optAmount(fd, "received"),
          revenueCategoryId: fd.get("revenueCategoryId"),
        });
        id = order.id;
      } else {
        const order = await createOrder(tx, userId, {
          clientId,
          activity: fd.get("activity"),
          catalogItemId: fd.get("catalogItemId"),
          title: fd.get("title"),
          description: fd.get("description"),
          orderDate: fd.get("orderDate"),
          agreedPrice: amount0(fd, "agreedPrice"),
          dueDate: fd.get("dueDate"),
          paymentDueDate: fd.get("paymentDueDate"),
          status: fd.get("status"),
        });
        id = order.id;
      }
    });
  });
  if (r?.error) return r;
  refresh();
  redirect(`/commandes/${id}`);
}

export async function updateOrderAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const r = await run(() =>
    updateOrder(prisma, userId, f(fd, "id"), {
      activity: fd.get("activity"),
      title: fd.get("title"),
      description: fd.get("description"),
      orderDate: fd.get("orderDate"),
      agreedPrice: amount0(fd, "agreedPrice"),
      dueDate: fd.get("dueDate"),
      paymentDueDate: fd.get("paymentDueDate"),
      status: fd.get("status"),
      notes: fd.get("notes"),
    }),
  );
  if (r?.error) return r;
  refresh();
  return { ok: "Commande mise à jour." };
}

// ---------- Étapes ----------

function stepFields(fd: FormData) {
  return {
    title: fd.get("title"),
    description: fd.get("description"),
    startDate: fd.get("startDate"),
    dueDate: fd.get("dueDate"),
    status: fd.get("status") || undefined,
    notes: fd.get("notes"),
  };
}

export async function addStepAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const r = await run(() => addStep(prisma, userId, f(fd, "orderId"), stepFields(fd)));
  if (r?.error) return r;
  refresh();
  return { ok: "Étape ajoutée." };
}

export async function updateStepAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const r = await run(() => updateStep(prisma, userId, f(fd, "id"), stepFields(fd)));
  if (r?.error) return r;
  refresh();
  return { ok: "Étape enregistrée." };
}

export async function stepStatusAction(fd: FormData) {
  const { userId } = await requireUser();
  await setStepStatus(prisma, userId, f(fd, "id"), f(fd, "status"));
  refresh();
}

export async function moveStepAction(fd: FormData) {
  const { userId } = await requireUser();
  await moveStep(prisma, userId, f(fd, "id"), f(fd, "direction") === "up" ? "up" : "down");
  refresh();
}

export async function deleteStepAction(fd: FormData) {
  const { userId } = await requireUser();
  await deleteStep(prisma, userId, f(fd, "id"));
  refresh();
}

// ---------- Charges ----------

export async function addChargeAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const r = await run(() =>
    addCharge(prisma, userId, f(fd, "orderId"), {
      label: fd.get("label"),
      categoryId: fd.get("categoryId"),
      plannedAmount: amount0(fd, "plannedAmount"),
      comment: fd.get("comment"),
      unplanned: f(fd, "unplanned") === "on",
    }),
  );
  if (r?.error) return r;
  refresh();
  return { ok: "Charge ajoutée." };
}

export async function updateChargeAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const r = await run(() =>
    updateChargePlan(prisma, userId, f(fd, "id"), {
      label: fd.get("label"),
      categoryId: fd.get("categoryId"),
      plannedAmount: amount0(fd, "plannedAmount"),
      comment: fd.get("comment"),
    }),
  );
  if (r?.error) return r;
  refresh();
  return { ok: "Charge enregistrée." };
}

export async function deleteChargeAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const r = await run(() => deleteCharge(prisma, userId, f(fd, "id")));
  if (r?.error) return r;
  refresh();
  return undefined;
}

export async function payChargeAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const r = await run(() =>
    payCharge(prisma, userId, f(fd, "id"), { amount: parseAmount(f(fd, "amount")), date: fd.get("date"), description: fd.get("description") }),
  );
  if (r?.error) return r;
  refresh();
  return { ok: "Dépense enregistrée dans le Wallet." };
}

// ---------- Paiements ----------

export async function recordPaymentAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const r = await run(() =>
    recordPayment(prisma, userId, f(fd, "orderId"), {
      amount: parseAmount(f(fd, "amount")),
      date: fd.get("date"),
      categoryId: fd.get("categoryId"),
      description: fd.get("description"),
    }),
  );
  if (r?.error) return r;
  refresh();
  return { ok: "Paiement enregistré : le Wallet a augmenté du montant reçu." };
}

export async function refundAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const r = await run(() =>
    refundPayment(prisma, userId, f(fd, "orderId"), { amount: parseAmount(f(fd, "amount")), date: fd.get("date"), description: fd.get("description") }),
  );
  if (r?.error) return r;
  refresh();
  return { ok: "Remboursement enregistré." };
}
