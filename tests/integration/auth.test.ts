import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  MAX_FAILED_ATTEMPTS,
  checkSession,
  createSession,
  isLockedOut,
  logEvent,
  passwordCheckTiming,
  replaceBackupCodes,
  verifySecondFactor,
} from "@/lib/auth/core";
import { totpCode } from "@/lib/totp";
import { createOwner, prisma, resetDb } from "./helpers";

let user: Awaited<ReturnType<typeof createOwner>>;

beforeEach(async () => {
  await resetDb();
  user = await createOwner();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("mot de passe", () => {
  it("n'est jamais stocké en clair et se vérifie", async () => {
    expect(user.passwordHash).not.toContain("phrase-de-test");
    expect(user.passwordHash.startsWith("$2")).toBe(true);
    expect(await passwordCheckTiming("phrase-de-test-assez-longue", user.passwordHash)).toBe(true);
    expect(await passwordCheckTiming("mauvais", user.passwordHash)).toBe(false);
    expect(await passwordCheckTiming("peu importe", null)).toBe(false);
  });
});

describe("second facteur", () => {
  it("accepte le code TOTP courant une seule fois", async () => {
    const now = Date.now();
    const code = totpCode(user.totpSecret, now);
    expect(await verifySecondFactor(prisma, user.id, code, now)).toBe("totp");
    expect(await verifySecondFactor(prisma, user.id, code, now)).toBeNull();
  });

  it("refuse un code faux", async () => {
    const now = Date.now();
    const wrong = String((Number(totpCode(user.totpSecret, now)) + 1) % 1_000_000).padStart(6, "0");
    expect(await verifySecondFactor(prisma, user.id, wrong, now)).toBeNull();
  });

  it("accepte chaque code de secours une seule fois, quel que soit le format saisi", async () => {
    const codes = await replaceBackupCodes(prisma, user.id);
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    const stored = await prisma.backupCode.findMany({ where: { userId: user.id } });
    expect(stored.every((c) => !codes.includes(c.codeHash))).toBe(true); // stockés hachés
    expect(await verifySecondFactor(prisma, user.id, codes[0].toLowerCase().replace("-", " "))).toBe("backup");
    expect(await verifySecondFactor(prisma, user.id, codes[0])).toBeNull();
    expect(await prisma.backupCode.count({ where: { userId: user.id, usedAt: null } })).toBe(9);
  });

  it("régénérer les codes invalide les anciens", async () => {
    const old = await replaceBackupCodes(prisma, user.id);
    await replaceBackupCodes(prisma, user.id);
    expect(await verifySecondFactor(prisma, user.id, old[1])).toBeNull();
  });
});

describe("limitation des tentatives", () => {
  it(`bloque après ${MAX_FAILED_ATTEMPTS} échecs en 15 minutes, par e-mail ou par IP`, async () => {
    for (let i = 0; i < MAX_FAILED_ATTEMPTS - 1; i++) {
      await logEvent(prisma, "LOGIN_FAILED", { email: user.email, ip: "10.0.0.1" });
    }
    expect(await isLockedOut(prisma, user.email, "10.0.0.1")).toBe(false);
    await logEvent(prisma, "MFA_FAILED", { email: user.email, ip: "10.0.0.1" });
    expect(await isLockedOut(prisma, user.email, "10.0.0.2")).toBe(true); // même e-mail, autre IP
    expect(await isLockedOut(prisma, "autre@x.fr", "10.0.0.1")).toBe(true); // même IP, autre e-mail
    expect(await isLockedOut(prisma, "autre@x.fr", "10.0.0.9")).toBe(false);
  });

  it("le blocage expire après 15 minutes", async () => {
    for (let i = 0; i < MAX_FAILED_ATTEMPTS; i++) {
      await logEvent(prisma, "LOGIN_FAILED", { email: user.email, ip: "10.0.0.1" });
    }
    expect(await isLockedOut(prisma, user.email, null, new Date(Date.now() + 16 * 60_000))).toBe(false);
  });
});

describe("sessions", () => {
  it("une session en attente du second facteur n'est pas active", async () => {
    const { token } = await createSession(prisma, user.id, false);
    expect((await checkSession(prisma, token)).status).toBe("pending");
  });

  it("ne stocke que le hash du jeton", async () => {
    const { token } = await createSession(prisma, user.id, true);
    const stored = await prisma.session.findFirstOrThrow({ where: { userId: user.id } });
    expect(stored.tokenHash).not.toBe(token);
    expect((await checkSession(prisma, "jeton-invente")).status).toBe("none");
  });

  it("expire après le délai d'inactivité et est supprimée", async () => {
    const start = new Date("2026-12-07T10:00:00Z");
    const { token } = await createSession(prisma, user.id, true, start);
    // Navigateur : 5 minutes d'inactivité par défaut.
    expect((await checkSession(prisma, token, new Date("2026-12-07T10:04:00Z"))).status).toBe("active");
    // Activité à 10h04 → encore active à 10h08 (4 min d'inactivité < 5).
    expect((await checkSession(prisma, token, new Date("2026-12-07T10:08:00Z"))).status).toBe("active");
    // 6 min sans activité → expirée.
    expect((await checkSession(prisma, token, new Date("2026-12-07T10:14:00Z"))).status).toBe("none");
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
  });

  it("application installée : pas d'expiration par inactivité, l'expiration recule à chaque utilisation", async () => {
    const start = new Date("2026-12-07T10:00:00Z");
    const { token, expiresAt } = await createSession(prisma, user.id, true, start, true);
    expect(expiresAt.getTime() - start.getTime()).toBe(400 * 24 * 3600_000);
    // 3 jours sans ouvrir l'application : toujours connecté.
    const later = new Date("2026-12-10T10:00:00Z");
    const s = await checkSession(prisma, token, later);
    expect(s.status).toBe("active");
    expect(s.status === "active" && s.installedApp).toBe(true);
    const row = await prisma.session.findFirstOrThrow({ where: { userId: user.id } });
    expect(row.expiresAt.getTime()).toBe(later.getTime() + 400 * 24 * 3600_000);
    // 300 jours sans l'ouvrir : toujours connecté (la limite part de la dernière utilisation).
    expect((await checkSession(prisma, token, new Date("2027-10-06T10:00:00Z"))).status).toBe("active");
  });

  it("navigateur : le délai d'inactivité s'applique même si l'application installée est demandée avant le second facteur", async () => {
    const { token } = await createSession(prisma, user.id, false, new Date("2026-12-07T10:00:00Z"), true);
    const row = await prisma.session.findFirstOrThrow({ where: { userId: user.id } });
    expect(row.installedApp).toBe(false);
    expect((await checkSession(prisma, token, new Date("2026-12-07T10:05:00Z"))).status).toBe("pending");
  });

  it("une session en attente expire après 10 minutes", async () => {
    const start = new Date("2026-12-07T10:00:00Z");
    const { token } = await createSession(prisma, user.id, false, start);
    expect((await checkSession(prisma, token, new Date("2026-12-07T10:11:00Z"))).status).toBe("none");
  });
});
