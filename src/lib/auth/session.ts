import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { checkSession, createSession, sha256 } from "./core";

export const SESSION_COOKIE = "gp_session";

export async function clientIp(): Promise<string | null> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
}

export async function startSession(userId: string, mfaVerified: boolean) {
  const { token, expiresAt } = await createSession(prisma, userId, mfaVerified);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function endSession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await prisma.session.deleteMany({ where: { tokenHash: sha256(token) } });
  store.delete(SESSION_COOKIE);
}

export async function readSession() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return checkSession(prisma, token);
}

/** À appeler en tête de chaque page et action protégée. Redirige vers la connexion sinon. */
export async function requireUser(): Promise<{ userId: string; email: string }> {
  const s = await readSession();
  if (s.status !== "active") redirect("/connexion");
  return { userId: s.userId, email: s.email };
}
