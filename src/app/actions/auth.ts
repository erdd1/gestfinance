"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { isLockedOut, logEvent, passwordCheckTiming, unlockWithPin, verifySecondFactor } from "@/lib/auth/core";
import { clientIp, endSession, readSession, startSession } from "@/lib/auth/session";
import type { FormState } from "@/components/form";

const emailSchema = z.string().trim().toLowerCase().email("Adresse e-mail invalide.").max(200);

// ---------- Connexion ----------

export async function loginPasswordAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const email = emailSchema.safeParse(formData.get("email"));
  if (!email.success) return { error: "E-mail ou mot de passe incorrect." };
  const password = String(formData.get("password") ?? "");
  const ip = await clientIp();

  if (await isLockedOut(prisma, email.data, ip)) {
    await logEvent(prisma, "LOGIN_BLOCKED", { email: email.data, ip });
    return { error: "Trop de tentatives échouées. Réessayez dans 15 minutes." };
  }

  const user = await prisma.user.findUnique({ where: { email: email.data } });
  const ok = await passwordCheckTiming(password, user?.passwordHash ?? null);
  if (!user || !ok) {
    await logEvent(prisma, "LOGIN_FAILED", { userId: user?.id, email: email.data, ip, detail: "mot de passe" });
    return { error: "E-mail ou mot de passe incorrect." };
  }
  // Un compte créé par le script a toujours la double authentification activée.
  if (!user.totpEnabled) return { error: "Compte incomplet : recréez-le avec le script de création de compte." };

  await startSession(user.id, false);
  await logEvent(prisma, "LOGIN_PASSWORD_OK", { userId: user.id, email: user.email, ip });
  redirect("/connexion");
}

export async function loginSecondFactorAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await readSession();
  if (session.status !== "pending") redirect("/connexion");
  const user = await prisma.user.findUniqueOrThrow({ where: { id: session.userId } });
  const ip = await clientIp();

  if (await isLockedOut(prisma, user.email, ip)) {
    await logEvent(prisma, "LOGIN_BLOCKED", { userId: user.id, email: user.email, ip });
    await endSession();
    return { error: "Trop de tentatives échouées. Réessayez dans 15 minutes." };
  }

  const method = await verifySecondFactor(prisma, user.id, String(formData.get("code") ?? ""));
  if (!method) {
    await logEvent(prisma, "MFA_FAILED", { userId: user.id, email: user.email, ip });
    return { error: "Code incorrect ou déjà utilisé." };
  }

  await prisma.session.delete({ where: { id: session.sessionId } });
  // Application installée sur l'écran d'accueil : la session n'expire pas par inactivité.
  await startSession(user.id, true, formData.get("installedApp") === "1");
  await logEvent(prisma, method === "backup" ? "BACKUP_CODE_USED" : "MFA_OK", { userId: user.id, email: user.email, ip });
  redirect("/");
}

export async function logoutAction() {
  const session = await readSession();
  if (session.status !== "none") {
    await logEvent(prisma, "LOGOUT", { userId: session.userId, ip: await clientIp() });
  }
  await endSession();
  redirect("/connexion");
}

// ---------- Déverrouillage par code PIN (application installée) ----------

export async function unlockPinAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await readSession();
  if (session.status === "active") redirect("/");
  if (session.status !== "locked") redirect("/connexion");
  const ip = await clientIp();
  const result = await unlockWithPin(prisma, session.sessionId, String(formData.get("pin") ?? "").trim());
  if (result.status === "ok") {
    await logEvent(prisma, "PIN_UNLOCKED", { userId: session.userId, ip });
    redirect("/");
  }
  await logEvent(prisma, "PIN_FAILED", { userId: session.userId, ip, detail: result.status === "ended" ? "session fermée" : undefined });
  if (result.status === "ended") {
    await endSession();
    redirect("/connexion");
  }
  return { error: `Code PIN incorrect. Encore ${result.remaining} essai(s) avant de devoir vous reconnecter.` };
}
