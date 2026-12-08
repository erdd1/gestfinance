import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createOwnerAccount, ownerExists, validateOwnerInput } from "@/lib/auth/owner";
import { checkSession, createSession, passwordCheckTiming, verifySecondFactor } from "@/lib/auth/core";
import { generateTotpSecret, totpCode } from "@/lib/totp";
import { prisma, resetDb } from "./helpers";

beforeEach(async () => {
  await resetDb();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("création du compte propriétaire (script)", () => {
  it("crée un compte complet : mot de passe haché, 2FA activée, catégories, 10 codes de secours", async () => {
    const secret = generateTotpSecret();
    const now = Date.now();
    const res = await createOwnerAccount(prisma, {
      email: " Cabrel@Example.com ",
      password: "phrase-assez-longue-2026",
      confirm: "phrase-assez-longue-2026",
      totpSecret: secret,
      totpCode: totpCode(secret, now),
      now,
    });
    expect(res.email).toBe("cabrel@example.com");
    expect(res.backupCodes).toHaveLength(10);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: res.userId } });
    expect(user.totpEnabled).toBe(true);
    expect(user.passwordHash).not.toContain("phrase");
    expect(await passwordCheckTiming("phrase-assez-longue-2026", user.passwordHash)).toBe(true);
    expect(await prisma.category.count({ where: { userId: user.id } })).toBeGreaterThan(5);
    // Le code utilisé pour la création ne peut pas resservir ; un code de secours fonctionne.
    expect(await verifySecondFactor(prisma, user.id, totpCode(secret, now), now)).toBeNull();
    expect(await verifySecondFactor(prisma, user.id, res.backupCodes[0])).toBe("backup");
    // Une session complète peut être ouverte normalement.
    const { token } = await createSession(prisma, user.id, true);
    expect((await checkSession(prisma, token)).status).toBe("active");
  });

  it("n'enregistre rien si le code Google Authenticator est faux", async () => {
    const secret = generateTotpSecret();
    await expect(
      createOwnerAccount(prisma, { email: "a@b.cm", password: "phrase-assez-longue", confirm: "phrase-assez-longue", totpSecret: secret, totpCode: "000000" }),
    ).rejects.toThrow("incorrect");
    expect(await ownerExists(prisma)).toBe(false);
  });

  it("refuse un second compte : un seul propriétaire", async () => {
    const secret = generateTotpSecret();
    const now = Date.now();
    const base = { password: "phrase-assez-longue", confirm: "phrase-assez-longue", totpSecret: secret, now };
    await createOwnerAccount(prisma, { ...base, email: "a@b.cm", totpCode: totpCode(secret, now) });
    await expect(createOwnerAccount(prisma, { ...base, email: "c@d.cm", totpCode: totpCode(secret, now + 30_000), now: now + 30_000 })).rejects.toThrow(
      "existe déjà",
    );
  });

  it("valide e-mail, longueur et confirmation du mot de passe", () => {
    expect(() => validateOwnerInput("pas-un-mail", "phrase-assez-longue", "phrase-assez-longue")).toThrow("e-mail");
    expect(() => validateOwnerInput("a@b.cm", "court", "court")).toThrow("12");
    expect(() => validateOwnerInput("a@b.cm", "phrase-assez-longue", "autre-phrase-longue")).toThrow("correspondent");
  });
});
