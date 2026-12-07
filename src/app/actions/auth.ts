"use server";

import { redirect } from "next/navigation";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import {
  MIN_PASSWORD_LENGTH,
  hashPassword,
  isLockedOut,
  logEvent,
  passwordCheckTiming,
  replaceBackupCodes,
  verifySecondFactor,
} from "@/lib/auth/core";
import { clientIp, endSession, readSession, startSession } from "@/lib/auth/session";
import { generateTotpSecret, verifyTotp } from "@/lib/totp";
import { seedDefaultCategories } from "@/lib/wallet/service";
import type { FormState } from "@/components/form";

const emailSchema = z.string().trim().toLowerCase().email("Adresse e-mail invalide.").max(200);

function sameSecret(a: string, b: string) {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

// ---------- Configuration initiale ----------

export async function setupAccountAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const existing = await prisma.user.findFirst();
  if (existing?.totpEnabled) redirect("/connexion");

  const setupToken = process.env.SETUP_TOKEN;
  if (setupToken && !sameSecret(String(formData.get("setupToken") ?? ""), setupToken)) {
    return { error: "Jeton de configuration incorrect." };
  }

  const email = emailSchema.safeParse(formData.get("email"));
  if (!email.success) return { error: email.error.issues[0].message };
  const password = String(formData.get("password") ?? "");
  const ip = await clientIp();

  if (existing) {
    // Configuration commencée mais non terminée : on la reprend avec les mêmes identifiants.
    if (await isLockedOut(prisma, email.data, ip)) return { error: "Trop de tentatives. Réessayez dans 15 minutes." };
    const ok = existing.email === email.data && (await passwordCheckTiming(password, existing.passwordHash));
    if (!ok) {
      await logEvent(prisma, "LOGIN_FAILED", { email: email.data, ip, detail: "reprise configuration" });
      return { error: "Un compte est déjà en cours de configuration : saisissez le même e-mail et le même mot de passe." };
    }
    await startSession(existing.id, false);
    redirect("/configuration");
  }

  if (password.length < MIN_PASSWORD_LENGTH) {
    return { error: `Le mot de passe doit contenir au moins ${MIN_PASSWORD_LENGTH} caractères.` };
  }
  if (password.length > 200) return { error: "Mot de passe trop long." };
  if (password !== String(formData.get("confirm") ?? "")) return { error: "Les deux mots de passe ne correspondent pas." };

  const user = await prisma.user.create({
    data: { email: email.data, passwordHash: await hashPassword(password), totpSecret: generateTotpSecret() },
  });
  await seedDefaultCategories(prisma, user.id);
  await logEvent(prisma, "SETUP_STARTED", { userId: user.id, email: user.email, ip });
  await startSession(user.id, false);
  redirect("/configuration");
}

export type CodesState = { error?: string; codes?: string[] } | undefined;

export async function confirmTotpSetupAction(_prev: CodesState, formData: FormData): Promise<CodesState> {
  const session = await readSession();
  if (session.status !== "pending") redirect("/configuration");
  const user = await prisma.user.findUniqueOrThrow({ where: { id: session.userId } });
  if (user.totpEnabled) redirect("/connexion");

  const ip = await clientIp();
  if (await isLockedOut(prisma, user.email, ip)) return { error: "Trop de tentatives. Réessayez dans 15 minutes." };
  const step = verifyTotp(user.totpSecret, String(formData.get("code") ?? ""), user.totpLastStep);
  if (step === null) {
    await logEvent(prisma, "MFA_FAILED", { userId: user.id, email: user.email, ip, detail: "configuration" });
    return { error: "Code incorrect. Vérifiez l'heure de votre téléphone et saisissez le code affiché." };
  }

  await prisma.user.update({ where: { id: user.id }, data: { totpEnabled: true, totpLastStep: step } });
  const codes = await replaceBackupCodes(prisma, user.id);
  await prisma.session.delete({ where: { id: session.sessionId } });
  await startSession(user.id, true);
  await logEvent(prisma, "SETUP_COMPLETED", { userId: user.id, ip });
  return { codes };
}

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
  if (!user.totpEnabled) redirect("/configuration");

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
  await startSession(user.id, true);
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
