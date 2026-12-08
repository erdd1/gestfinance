"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { clientIp, requireUser } from "@/lib/auth/session";
import { clearPin, logEvent, replaceBackupCodes, setPin, validatePin, verifySecondFactor } from "@/lib/auth/core";
import { withdrawForExpense } from "@/lib/envelopes/effects";
import { parseAmount } from "@/lib/money";
import {
  WalletError,
  addTransaction,
  correctTransaction,
  createCategory,
  renameCategory,
  reverseTransaction,
  setCategoryActive,
  setOpeningBalance,
} from "@/lib/wallet/service";
import type { Group } from "@/lib/wallet/calc";
import type { FormState } from "@/components/form";

const GROUPS: Group[] = ["REVENU_PRO", "SALAIRE", "AUTRE_REVENU", "DEPENSE_PRO", "RETRAIT_PERSO", "AUTRE_SORTIE"];

/** Exécute une opération métier ; une erreur de règle de gestion devient un message pour l'utilisateur. */
async function run(fn: () => Promise<unknown>): Promise<FormState> {
  try {
    await fn();
    return undefined;
  } catch (e) {
    if (e instanceof WalletError) return { error: e.message };
    throw e;
  }
}

function field(fd: FormData, name: string): string {
  return String(fd.get(name) ?? "");
}

function refresh() {
  revalidatePath("/", "layout");
}

export async function setOpeningAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const raw = field(fd, "amount").trim();
  const amount = /^0+$/.test(raw) ? 0 : parseAmount(raw);
  const ip = await clientIp();
  const result = await run(() => setOpeningBalance(prisma, userId, amount, field(fd, "date"), ip));
  if (result?.error) return result;
  refresh();
  if (field(fd, "redirectTo") === "/") redirect("/");
  return { ok: "Solde d'ouverture enregistré." };
}

export async function addTransactionAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const direction = field(fd, "direction") === "OUT" ? "OUT" : "IN";
  const envelopeId = direction === "OUT" ? field(fd, "envelopeId") : "";
  // Saisie et prélèvement éventuel sur une caisse : enregistrés ensemble, ou pas du tout.
  const result = await run(() =>
    prisma.$transaction(async (tx) => {
      const t = await addTransaction(tx, userId, {
        direction,
        amount: parseAmount(field(fd, "amount")),
        date: field(fd, "date"),
        categoryId: field(fd, "categoryId"),
        description: field(fd, "description"),
      });
      if (envelopeId) {
        await withdrawForExpense(tx, userId, { envelopeId, transactionId: t.id, amount: t.amount, date: t.date, description: t.description || "Dépense" });
      }
    }),
  );
  if (result?.error) return result;
  refresh();
  redirect(`/operations?ajout=${direction === "IN" ? "entree" : "sortie"}`);
}

export async function reverseTransactionAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const id = field(fd, "id");
  const reason = field(fd, "reason").trim();
  if (reason.length < 3) return { error: "Indiquez le motif de l'annulation." };
  const ip = await clientIp();
  const result = await run(() => reverseTransaction(prisma, userId, id, reason, ip));
  if (result?.error) return result;
  refresh();
  redirect(`/operations/${id}`);
}

export async function correctTransactionAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const id = field(fd, "id");
  const ip = await clientIp();
  let newId = "";
  const result = await run(async () => {
    const created = await correctTransaction(
      prisma,
      userId,
      id,
      {
        amount: parseAmount(field(fd, "amount")),
        date: field(fd, "date"),
        categoryId: field(fd, "categoryId"),
        description: field(fd, "description"),
      },
      ip,
    );
    newId = created.id;
  });
  if (result?.error) return result;
  refresh();
  redirect(`/operations/${newId}`);
}

// ---------- Catégories ----------

export async function createCategoryAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const group = field(fd, "group") as Group;
  if (!GROUPS.includes(group)) return { error: "Choisissez un groupe." };
  const result = await run(() => createCategory(prisma, userId, { name: fd.get("name"), group }));
  if (result?.error) return result;
  refresh();
  return { ok: "Catégorie créée." };
}

export async function renameCategoryAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const result = await run(() => renameCategory(prisma, userId, field(fd, "id"), fd.get("name")));
  if (result?.error) return result;
  refresh();
  return { ok: "Catégorie renommée." };
}

export async function toggleCategoryAction(fd: FormData) {
  const { userId } = await requireUser();
  await setCategoryActive(prisma, userId, field(fd, "id"), field(fd, "active") === "true");
  refresh();
}

// ---------- Paramètres ----------

export async function updateIdleTimeoutAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const minutes = Number(field(fd, "minutes"));
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 240) {
    return { error: "Choisissez une durée entre 5 et 240 minutes." };
  }
  await prisma.user.update({ where: { id: userId }, data: { sessionIdleMinutes: minutes } });
  await logEvent(prisma, "SETTINGS_CHANGED", { userId, ip: await clientIp(), detail: `inactivité : ${minutes} min` });
  refresh();
  return { ok: "Délai d'inactivité enregistré." };
}

export type CodesState = { error?: string; codes?: string[] } | undefined;

export async function regenerateBackupCodesAction(_prev: CodesState, fd: FormData): Promise<CodesState> {
  const { userId } = await requireUser();
  const code = field(fd, "code").trim();
  if (!/^\d{3}\s?\d{3}$/.test(code)) return { error: "Saisissez le code à 6 chiffres de Google Authenticator." };
  const ok = await verifySecondFactor(prisma, userId, code);
  const ip = await clientIp();
  if (!ok) {
    await logEvent(prisma, "MFA_FAILED", { userId, ip, detail: "régénération des codes" });
    return { error: "Code incorrect ou déjà utilisé." };
  }
  const codes = await replaceBackupCodes(prisma, userId);
  await logEvent(prisma, "BACKUP_CODES_REGENERATED", { userId, ip });
  return { codes };
}

// ---------- Code PIN de l'application installée ----------

/** Active ou change le code PIN : exige le code Google Authenticator. */
export async function setPinAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const ip = await clientIp();
  const pin = field(fd, "pin").trim();
  const confirm = field(fd, "confirm").trim();
  // Le code PIN est vérifié d'abord : un code trop simple ne consomme pas le code Google Authenticator.
  try {
    validatePin(pin, confirm);
  } catch (e) {
    return { error: (e as Error).message };
  }
  if (!(await verifySecondFactor(prisma, userId, field(fd, "code").trim()))) {
    await logEvent(prisma, "MFA_FAILED", { userId, ip, detail: "code PIN" });
    return { error: "Code Google Authenticator incorrect ou déjà utilisé." };
  }
  await setPin(prisma, userId, pin, confirm);
  await logEvent(prisma, "PIN_ENABLED", { userId, ip });
  revalidatePath("/parametres");
  return { ok: "Code PIN enregistré. L'application installée le demandera après 12 h sans ouverture." };
}

/** Désactive le code PIN : exige le code Google Authenticator. */
export async function disablePinAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const { userId } = await requireUser();
  const ip = await clientIp();
  if (!(await verifySecondFactor(prisma, userId, field(fd, "code").trim()))) {
    await logEvent(prisma, "MFA_FAILED", { userId, ip, detail: "désactivation du code PIN" });
    return { error: "Code Google Authenticator incorrect ou déjà utilisé." };
  }
  await clearPin(prisma, userId);
  await logEvent(prisma, "PIN_DISABLED", { userId, ip });
  revalidatePath("/parametres");
  return { ok: "Code PIN désactivé." };
}
