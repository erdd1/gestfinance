import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { checkSession, createSession, sha256 } from "./core";

export const SESSION_COOKIE = "gp_session";
/** Présent seulement pour une session de l'application installée : le proxy prolonge alors les cookies. */
export const APP_COOKIE = "gp_app";

export async function clientIp(): Promise<string | null> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
}

export async function startSession(userId: string, mfaVerified: boolean, installedApp = false) {
  const { token, expiresAt } = await createSession(prisma, userId, mfaVerified, new Date(), installedApp);
  const store = await cookies();
  const options = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", expires: expiresAt };
  store.set(SESSION_COOKIE, token, options);
  if (mfaVerified && installedApp) store.set(APP_COOKIE, "1", options);
  else store.delete(APP_COOKIE);
}

export async function endSession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await prisma.session.deleteMany({ where: { tokenHash: sha256(token) } });
  store.delete(SESSION_COOKIE);
  store.delete(APP_COOKIE);
}

export async function readSession() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return checkSession(prisma, token);
}

/** À appeler en tête de chaque page et action protégée. Redirige vers la connexion sinon. */
export async function requireUser(): Promise<{ userId: string; email: string }> {
  const s = await readSession();
  if (s.status === "locked") redirect("/verrou");
  if (s.status !== "active") redirect("/connexion");
  return { userId: s.userId, email: s.email };
}
