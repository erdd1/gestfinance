/**
 * Logique d'authentification indépendante de Next.js (testable) :
 * mots de passe, codes de secours, limitation des tentatives, sessions, journal de sécurité.
 */
import { createHash, randomBytes, randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import type { Db } from "@/lib/db";
import type { SecurityEventType } from "@/generated/prisma/enums";
import { verifyTotp } from "@/lib/totp";

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_WINDOW_MS = 15 * 60_000;
export const PENDING_MFA_MS = 10 * 60_000;
export const SESSION_MAX_MS = 7 * 24 * 60 * 60_000;
/** Application installée sur l'écran d'accueil : session glissante de 400 jours (maximum accepté par les navigateurs pour un cookie). */
export const APP_SESSION_MS = 400 * 24 * 60 * 60_000;
export const BACKUP_CODE_COUNT = 10;
/** Application installée avec code PIN : verrouillage après 12 h d'affilée sans ouverture. */
export const PIN_IDLE_MS = 12 * 60 * 60_000;
/** Au-delà de 5 codes PIN faux, la session est fermée : reconnexion complète (mot de passe + code). */
export const PIN_MAX_FAILURES = 5;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

/** Hash constant utilisé quand l'e-mail est inconnu, pour ne pas révéler son existence par le temps de réponse. */
let dummyHash: string | null = null;
function getDummyHash(): string {
  dummyHash ??= bcrypt.hashSync("mot-de-passe-factice", 12);
  return dummyHash;
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export async function logEvent(
  db: Db,
  type: SecurityEventType,
  data: { userId?: string | null; email?: string | null; ip?: string | null; detail?: string } = {},
) {
  await db.securityEvent.create({
    data: {
      type,
      userId: data.userId ?? null,
      email: data.email ?? null,
      ip: data.ip ?? null,
      detail: data.detail ?? null,
    },
  });
}

/** Vrai si trop d'échecs récents pour cet e-mail ou cette adresse IP. */
export async function isLockedOut(db: Db, email: string, ip: string | null, now = new Date()): Promise<boolean> {
  const since = new Date(now.getTime() - LOCK_WINDOW_MS);
  const or: { email?: string; ip?: string }[] = [{ email }];
  if (ip) or.push({ ip });
  const failures = await db.securityEvent.count({
    where: { type: { in: ["LOGIN_FAILED", "MFA_FAILED"] }, createdAt: { gte: since }, OR: or },
  });
  return failures >= MAX_FAILED_ATTEMPTS;
}

// ---------- Sessions ----------

export function newSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export async function createSession(db: Db, userId: string, mfaVerified: boolean, now = new Date(), installedApp = false) {
  const token = newSessionToken();
  const app = mfaVerified && installedApp;
  const expiresAt = new Date(now.getTime() + (!mfaVerified ? PENDING_MFA_MS : app ? APP_SESSION_MS : SESSION_MAX_MS));
  await db.session.create({
    data: { userId, tokenHash: sha256(token), mfaVerified, installedApp: app, expiresAt, lastSeenAt: now, createdAt: now },
  });
  return { token, expiresAt };
}

export type SessionCheck =
  | { status: "none" }
  | { status: "pending"; sessionId: string; userId: string }
  | { status: "locked"; sessionId: string; userId: string }
  | { status: "active"; sessionId: string; userId: string; email: string; installedApp: boolean };

/**
 * Valide un jeton : existe, non expiré, et actif depuis moins du délai d'inactivité.
 * Prolonge la dernière activité (au plus une écriture par minute).
 * Application installée : pas de délai d'inactivité, et l'expiration recule à chaque utilisation.
 */
export async function checkSession(db: Db, token: string | undefined, now = new Date()): Promise<SessionCheck> {
  if (!token) return { status: "none" };
  const session = await db.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: { select: { email: true, sessionIdleMinutes: true, pinHash: true } } },
  });
  if (!session) return { status: "none" };
  const idleMs = session.user.sessionIdleMinutes * 60_000;
  const idle = session.mfaVerified && !session.installedApp && now.getTime() - session.lastSeenAt.getTime() > idleMs;
  const expired = session.expiresAt <= now || idle;
  if (expired) {
    await db.session.delete({ where: { id: session.id } }).catch(() => {});
    return { status: "none" };
  }
  if (!session.mfaVerified) return { status: "pending", sessionId: session.id, userId: session.userId };
  // Application installée protégée par un code PIN : verrouillée après 12 h sans ouverture.
  if (session.installedApp && session.user.pinHash) {
    if (session.pinLocked) return { status: "locked", sessionId: session.id, userId: session.userId };
    if (now.getTime() - session.lastSeenAt.getTime() > PIN_IDLE_MS) {
      await db.session.update({ where: { id: session.id }, data: { pinLocked: true } });
      return { status: "locked", sessionId: session.id, userId: session.userId };
    }
  }
  if (now.getTime() - session.lastSeenAt.getTime() > 60_000) {
    await db.session.update({
      where: { id: session.id },
      data: { lastSeenAt: now, ...(session.installedApp ? { expiresAt: new Date(now.getTime() + APP_SESSION_MS) } : {}) },
    });
  }
  return { status: "active", sessionId: session.id, userId: session.userId, email: session.user.email, installedApp: session.installedApp };
}

// ---------- Codes de secours ----------

/** Codes de la forme « ABCD-EFGH » (alphabet sans caractères ambigus). */
export function generateBackupCodes(count = BACKUP_CODE_COUNT): string[] {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: count }, () => {
    let s = "";
    for (let i = 0; i < 8; i++) s += alphabet[randomInt(alphabet.length)];
    return `${s.slice(0, 4)}-${s.slice(4)}`;
  });
}

export function normalizeBackupCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Remplace tous les codes de secours de l'utilisateur ; retourne les codes en clair (affichés une seule fois). */
export async function replaceBackupCodes(db: Db, userId: string): Promise<string[]> {
  const codes = generateBackupCodes();
  await db.$transaction([
    db.backupCode.deleteMany({ where: { userId } }),
    db.backupCode.createMany({ data: codes.map((c) => ({ userId, codeHash: sha256(normalizeBackupCode(c)) })) }),
  ]);
  return codes;
}

/**
 * Vérifie le second facteur : code TOTP à 6 chiffres, ou code de secours (consommé).
 * Retourne la méthode utilisée, ou null.
 */
export async function verifySecondFactor(
  db: Db,
  userId: string,
  input: string,
  now = Date.now(),
): Promise<"totp" | "backup" | null> {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
  const trimmed = input.trim();
  if (/^\d{3}\s?\d{3}$/.test(trimmed)) {
    const step = verifyTotp(user.totpSecret, trimmed, user.totpLastStep, now);
    if (step === null) return null;
    // Mise à jour conditionnelle : empêche deux requêtes simultanées d'utiliser le même code.
    const updated = await db.user.updateMany({
      where: { id: userId, totpLastStep: { lt: step } },
      data: { totpLastStep: step },
    });
    return updated.count === 1 ? "totp" : null;
  }
  const normalized = normalizeBackupCode(trimmed);
  if (normalized.length !== 8) return null;
  const used = await db.backupCode.updateMany({
    where: { userId, codeHash: sha256(normalized), usedAt: null },
    data: { usedAt: new Date(now) },
  });
  return used.count === 1 ? "backup" : null;
}

export async function passwordCheckTiming(password: string, hash: string | null): Promise<boolean> {
  const ok = await verifyPassword(password, hash ?? getDummyHash());
  return hash !== null && ok;
}

// ---------- Code PIN (application installée) ----------

export function validatePin(pin: string, confirm: string): string {
  if (!/^\d{4}$/.test(pin)) throw new Error("Le code PIN doit contenir exactement 4 chiffres.");
  if (pin !== confirm) throw new Error("Les deux codes PIN ne sont pas identiques.");
  if (/^(\d)\1{3}$/.test(pin) || ["0123", "1234", "2345", "3456", "4567", "5678", "6789", "9876", "4321"].includes(pin)) {
    throw new Error("Code trop facile à deviner : évitez 1234, 0000 et les suites.");
  }
  return pin;
}

export async function setPin(db: Db, userId: string, pin: string, confirm: string) {
  validatePin(pin, confirm);
  await db.user.update({ where: { id: userId }, data: { pinHash: await bcrypt.hash(pin, 10) } });
}

export async function clearPin(db: Db, userId: string) {
  await db.user.update({ where: { id: userId }, data: { pinHash: null } });
  await db.session.updateMany({ where: { userId }, data: { pinLocked: false, pinFailures: 0 } });
}

export type UnlockResult = { status: "ok" } | { status: "wrong"; remaining: number } | { status: "ended" };

/** Déverrouille une session avec le code PIN ; ferme la session après trop d'erreurs. */
export async function unlockWithPin(db: Db, sessionId: string, pin: string, now = new Date()): Promise<UnlockResult> {
  const session = await db.session.findUnique({ where: { id: sessionId }, include: { user: { select: { pinHash: true } } } });
  if (!session) return { status: "ended" };
  if (!session.user.pinHash) {
    await db.session.update({ where: { id: sessionId }, data: { pinLocked: false, pinFailures: 0, lastSeenAt: now } });
    return { status: "ok" };
  }
  if (/^\d{4}$/.test(pin) && (await bcrypt.compare(pin, session.user.pinHash))) {
    await db.session.update({ where: { id: sessionId }, data: { pinLocked: false, pinFailures: 0, lastSeenAt: now } });
    return { status: "ok" };
  }
  const failures = session.pinFailures + 1;
  if (failures >= PIN_MAX_FAILURES) {
    await db.session.delete({ where: { id: sessionId } }).catch(() => {});
    return { status: "ended" };
  }
  await db.session.update({ where: { id: sessionId }, data: { pinFailures: failures } });
  return { status: "wrong", remaining: PIN_MAX_FAILURES - failures };
}
