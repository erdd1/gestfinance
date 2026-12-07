"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { parseAmount } from "@/lib/money";
import { WalletError } from "@/lib/wallet/service";
import {
  allocateFree,
  applyAllocation,
  cancelAllocation,
  contributeToGoal,
  createBudget,
  createEnvelope,
  createGoal,
  deleteProfile,
  refuseAllocation,
  releaseToFree,
  saveProfile,
  setBudgetActive,
  setGoalArchived,
  setupEnvelopes,
  transferBetween,
  updateBudget,
  updateEnvelope,
  updateGoal,
  withdrawFromGoal,
  type RuleInput,
} from "@/lib/envelopes/service";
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

const f = (fd: FormData, n: string) => String(fd.get(n) ?? "");
const optInt = (fd: FormData, n: string): number | null => {
  const raw = f(fd, n).trim();
  if (!raw) return null;
  if (/^0+$/.test(raw)) return 0;
  return parseAmount(raw) ?? Number.NaN;
};
/** Montant pouvant valoir 0 (lignes de répartition). */
const amount0 = (raw: string): number => {
  const t = raw.trim();
  if (!t || /^0+$/.test(t)) return 0;
  return parseAmount(t) ?? Number.NaN;
};

function refresh() {
  revalidatePath("/", "layout");
}

export async function setupEnvelopesAction() {
  const { userId } = await requireUser();
  await setupEnvelopes(prisma, userId);
  refresh();
}

export async function createEnvelopeAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const r = await run(() => createEnvelope(prisma, userId, { name: fd.get("name"), description: fd.get("description"), alertThreshold: optInt(fd, "alertThreshold") }));
  if (r?.error) return r;
  refresh();
  return { ok: "Enveloppe créée." };
}

export async function updateEnvelopeAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const r = await run(() =>
    updateEnvelope(prisma, userId, f(fd, "id"), {
      name: fd.get("name"),
      description: fd.get("description"),
      alertThreshold: optInt(fd, "alertThreshold"),
      active: f(fd, "active") !== "false",
    }),
  );
  if (r?.error) return r;
  refresh();
  return { ok: "Enveloppe enregistrée." };
}

/** Affecter de l'argent libre, le libérer, ou transférer entre enveloppes. */
export async function envelopeMoveAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const type = f(fd, "type");
  const amount = parseAmount(f(fd, "amount"));
  const common = { amount, date: fd.get("date"), description: fd.get("description") };
  const r = await run(() =>
    type === "liberer"
      ? releaseToFree(prisma, userId, { envelopeId: fd.get("envelopeId"), ...common })
      : type === "transferer"
        ? transferBetween(prisma, userId, { fromId: fd.get("envelopeId"), toId: fd.get("toId"), ...common })
        : allocateFree(prisma, userId, { envelopeId: fd.get("envelopeId"), ...common }),
  );
  if (r?.error) return r;
  refresh();
  return { ok: type === "liberer" ? "Montant rendu à l'argent libre." : type === "transferer" ? "Transfert effectué." : "Montant affecté." };
}

// ---------- Répartition ----------

function linesFrom(fd: FormData) {
  return fd
    .getAll("envelopeId")
    .map((id, i) => ({ envelopeId: String(id), amount: amount0(String(fd.getAll("lineAmount")[i] ?? "")) }));
}

export async function applyAllocationAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const tx = f(fd, "transactionId") || null;
  const r = await run(() =>
    applyAllocation(prisma, userId, {
      transactionId: tx,
      amount: tx ? null : parseAmount(f(fd, "amount")),
      profileName: f(fd, "profileName"),
      lines: linesFrom(fd),
      date: fd.get("date"),
    }),
  );
  if (r?.error) return r;
  refresh();
  redirect(`/enveloppes?reparti=1`);
}

export async function refuseAllocationAction(fd: FormData) {
  const { userId } = await requireUser();
  await refuseAllocation(prisma, userId, f(fd, "transactionId"));
  refresh();
  redirect("/repartition");
}

export async function cancelAllocationAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const r = await run(() => cancelAllocation(prisma, userId, f(fd, "id")));
  if (r?.error) return r;
  refresh();
  return { ok: "Répartition annulée." };
}

export async function saveProfileAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const ids = fd.getAll("envelopeId").map(String);
  const modes = fd.getAll("mode").map(String);
  const values = fd.getAll("value").map((v) => amount0(String(v)));
  const rules: RuleInput[] = ids.map((envelopeId, i) => ({ envelopeId, mode: modes[i] === "FIXED" ? "FIXED" : "PERCENT", value: values[i] }));
  const r = await run(() => saveProfile(prisma, userId, { id: f(fd, "id") || undefined, name: fd.get("name"), rules, isDefault: f(fd, "isDefault") === "on" }));
  if (r?.error) return r;
  refresh();
  return { ok: "Profil enregistré." };
}

export async function deleteProfileAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const r = await run(() => deleteProfile(prisma, userId, f(fd, "id")));
  if (r?.error) return r;
  refresh();
  return undefined;
}

// ---------- Objectifs ----------

function goalFields(fd: FormData) {
  return {
    name: fd.get("name"),
    target: parseAmount(f(fd, "target")),
    targetDate: fd.get("targetDate") || null,
    priority: Number(f(fd, "priority")),
    envelopeId: fd.get("envelopeId"),
  };
}

export async function saveGoalAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const id = f(fd, "id");
  const r = await run(() => (id ? updateGoal(prisma, userId, id, goalFields(fd)) : createGoal(prisma, userId, goalFields(fd))));
  if (r?.error) return r;
  refresh();
  return { ok: id ? "Objectif enregistré." : "Objectif créé." };
}

export async function goalMoveAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const input = { amount: parseAmount(f(fd, "amount")), date: fd.get("date") };
  const withdraw = f(fd, "type") === "retirer";
  const r = await run(() => (withdraw ? withdrawFromGoal(prisma, userId, f(fd, "id"), input) : contributeToGoal(prisma, userId, f(fd, "id"), input)));
  if (r?.error) return r;
  refresh();
  return { ok: withdraw ? "Retrait enregistré." : "Contribution enregistrée." };
}

export async function archiveGoalAction(fd: FormData) {
  const { userId } = await requireUser();
  await setGoalArchived(prisma, userId, f(fd, "id"), f(fd, "archived") === "true");
  refresh();
}

// ---------- Budgets ----------

function budgetFields(fd: FormData) {
  return {
    name: fd.get("name"),
    scope: fd.get("scope"),
    amount: parseAmount(f(fd, "amount")),
    categoryIds: fd.getAll("categoryIds").map(String),
    startDate: fd.get("startDate") || null,
    endDate: fd.get("endDate") || null,
    alertPercent: Number(f(fd, "alertPercent") || 80),
    carryOver: f(fd, "carryOver") === "on",
  };
}

export async function saveBudgetAction(_p: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const id = f(fd, "id");
  const r = await run(() => (id ? updateBudget(prisma, userId, id, budgetFields(fd)) : createBudget(prisma, userId, budgetFields(fd))));
  if (r?.error) return r;
  refresh();
  return { ok: id ? "Budget enregistré." : "Budget créé." };
}

export async function toggleBudgetAction(fd: FormData) {
  const { userId } = await requireUser();
  await setBudgetActive(prisma, userId, f(fd, "id"), f(fd, "active") === "true");
  refresh();
}
