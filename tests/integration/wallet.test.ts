import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  WalletError,
  addTransaction,
  correctTransaction,
  createCategory,
  getBalance,
  getOpening,
  getPeriodSummary,
  renameCategory,
  reverseTransaction,
  setCategoryActive,
  setOpeningBalance,
} from "@/lib/wallet/service";
import { category, createOwner, prisma, resetDb } from "./helpers";

let userId: string;

beforeEach(async () => {
  await resetDb();
  userId = (await createOwner()).id;
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe("solde d'ouverture", () => {
  it("est enregistré sans apparaître comme revenu (critère de recette)", async () => {
    await setOpeningBalance(prisma, userId, 300000, "2026-12-01");
    expect(await getBalance(prisma, userId)).toBe(300000);
    const s = await getPeriodSummary(prisma, userId, "2026-12-01", "2026-12-31");
    expect(s.totalIn).toBe(0);
    expect(s.totals.REVENU_PRO).toBe(0);
    expect(s.totals.OUVERTURE).toBe(300000);
  });

  it("se modifie par annulation + nouvelle saisie, avec trace dans le journal", async () => {
    await setOpeningBalance(prisma, userId, 300000, "2026-12-01");
    await setOpeningBalance(prisma, userId, 250000, "2026-12-02");
    expect(await getOpening(prisma, userId)).toEqual({ amount: 250000, date: "2026-12-02" });
    expect(await getBalance(prisma, userId)).toBe(250000);
    expect(await prisma.transaction.count({ where: { userId } })).toBe(3); // ouverture, annulation, nouvelle ouverture
    const log = await prisma.securityEvent.findMany({ where: { userId, type: "OPENING_BALANCE_SET" } });
    expect(log).toHaveLength(2);
    expect(log.at(-1)?.detail).toContain("300000 (2026-12-01) → 250000 (2026-12-02)");
  });

  it("accepte 0 mais refuse un montant négatif ou une date invalide", async () => {
    await setOpeningBalance(prisma, userId, 0, "2026-12-01");
    expect(await getBalance(prisma, userId)).toBe(0);
    await expect(setOpeningBalance(prisma, userId, -1, "2026-12-01")).rejects.toThrow(WalletError);
    await expect(setOpeningBalance(prisma, userId, 1000, "2026-13-01")).rejects.toThrow(WalletError);
  });
});

describe("entrées et sorties", () => {
  beforeEach(async () => {
    await setOpeningBalance(prisma, userId, 200000, "2026-12-01");
  });

  it("un salaire de 100 000 FCFA augmente le Wallet et reste classé comme salaire (critère de recette)", async () => {
    const salaire = await category(userId, "Salaire");
    await addTransaction(prisma, userId, { direction: "IN", amount: 100000, date: "2026-12-05", categoryId: salaire.id });
    expect(await getBalance(prisma, userId)).toBe(300000);
    const s = await getPeriodSummary(prisma, userId, "2026-12-01", "2026-12-31");
    expect(s.totals.SALAIRE).toBe(100000);
    expect(s.totals.REVENU_PRO).toBe(0);
    expect(s.businessResult).toBe(0);
  });

  it("une sortie de 50 000 FCFA diminue le Wallet d'autant (critère de recette)", async () => {
    const internet = await category(userId, "Internet");
    await addTransaction(prisma, userId, { direction: "OUT", amount: 50000, date: "2026-12-05", categoryId: internet.id });
    expect(await getBalance(prisma, userId)).toBe(150000);
  });

  it("sépare les dépenses personnelles des charges professionnelles (critère de recette)", async () => {
    const perso = await category(userId, "Dépense personnelle");
    const transport = await category(userId, "Transport");
    const client = await category(userId, "Paiement client");
    await addTransaction(prisma, userId, { direction: "IN", amount: 120000, date: "2026-12-03", categoryId: client.id });
    await addTransaction(prisma, userId, { direction: "OUT", amount: 15000, date: "2026-12-04", categoryId: transport.id });
    await addTransaction(prisma, userId, { direction: "OUT", amount: 40000, date: "2026-12-04", categoryId: perso.id });
    const s = await getPeriodSummary(prisma, userId, "2026-12-01", "2026-12-31");
    expect(s.totals.DEPENSE_PRO).toBe(15000);
    expect(s.totals.RETRAIT_PERSO).toBe(40000);
    expect(s.businessResult).toBe(105000); // le retrait personnel ne réduit pas le résultat du business
    expect(await getBalance(prisma, userId)).toBe(265000);
  });

  it("filtre par période : seules les opérations de la période comptent dans les totaux", async () => {
    const client = await category(userId, "Paiement client");
    await addTransaction(prisma, userId, { direction: "IN", amount: 10000, date: "2026-11-30", categoryId: client.id });
    await addTransaction(prisma, userId, { direction: "IN", amount: 20000, date: "2026-12-01", categoryId: client.id });
    await addTransaction(prisma, userId, { direction: "IN", amount: 40000, date: "2026-12-31", categoryId: client.id });
    await addTransaction(prisma, userId, { direction: "IN", amount: 80000, date: "2027-01-01", categoryId: client.id });
    expect((await getPeriodSummary(prisma, userId, "2026-12-01", "2026-12-31")).totals.REVENU_PRO).toBe(60000);
    expect((await getPeriodSummary(prisma, userId, "2026-11-01", "2026-11-30")).totals.REVENU_PRO).toBe(10000);
  });

  it("refuse une catégorie du mauvais sens, désactivée, d'ouverture ou d'un autre utilisateur", async () => {
    const internet = await category(userId, "Internet");
    const opening = await category(userId, "Solde d'ouverture");
    await expect(
      addTransaction(prisma, userId, { direction: "IN", amount: 1000, date: "2026-12-05", categoryId: internet.id }),
    ).rejects.toThrow("ne correspond pas");
    await expect(
      addTransaction(prisma, userId, { direction: "IN", amount: 1000, date: "2026-12-05", categoryId: opening.id }),
    ).rejects.toThrow(WalletError);
    await setCategoryActive(prisma, userId, internet.id, false);
    await expect(
      addTransaction(prisma, userId, { direction: "OUT", amount: 1000, date: "2026-12-05", categoryId: internet.id }),
    ).rejects.toThrow("désactivée");

    const other = await createOwner("autre@test.local");
    const otherCat = await category(other.id, "Transport");
    await expect(
      addTransaction(prisma, userId, { direction: "OUT", amount: 1000, date: "2026-12-05", categoryId: otherCat.id }),
    ).rejects.toThrow("introuvable");
  });

  it("refuse les montants invalides", async () => {
    const client = await category(userId, "Paiement client");
    for (const amount of [null, 0, -5, 1.5, 2_000_000_000]) {
      await expect(
        addTransaction(prisma, userId, { direction: "IN", amount, date: "2026-12-05", categoryId: client.id }),
      ).rejects.toThrow("Montant invalide");
    }
  });
});

describe("annulation et correction", () => {
  beforeEach(async () => {
    await setOpeningBalance(prisma, userId, 100000, "2026-12-01");
  });

  it("annule par une opération inverse : solde et totaux recalculés, rien n'est effacé, trace journalisée", async () => {
    const materiel = await category(userId, "Matériel");
    const tx = await addTransaction(prisma, userId, { direction: "OUT", amount: 30000, date: "2026-12-05", categoryId: materiel.id });
    expect(await getBalance(prisma, userId)).toBe(70000);

    await reverseTransaction(prisma, userId, tx.id, "saisie en double");
    expect(await getBalance(prisma, userId)).toBe(100000);
    expect((await getPeriodSummary(prisma, userId, "2026-12-01", "2026-12-31")).totals.DEPENSE_PRO).toBe(0);
    expect(await prisma.transaction.count({ where: { userId } })).toBe(3);
    expect(await prisma.securityEvent.count({ where: { userId, type: "TRANSACTION_REVERSED" } })).toBe(1);

    await expect(reverseTransaction(prisma, userId, tx.id, "encore")).rejects.toThrow("déjà annulée");
    const reversal = await prisma.transaction.findFirstOrThrow({ where: { reversesId: tx.id } });
    await expect(reverseTransaction(prisma, userId, reversal.id, "x")).rejects.toThrow("ne peut pas être annulée");
  });

  it("corrige : annulation + nouvelle opération liée, solde recalculé", async () => {
    const client = await category(userId, "Paiement client");
    const tx = await addTransaction(prisma, userId, { direction: "IN", amount: 50000, date: "2026-12-05", categoryId: client.id });
    const fixed = await correctTransaction(prisma, userId, tx.id, { amount: 45000, date: "2026-12-06", categoryId: client.id, description: "corrigé" });
    expect(fixed.replacesId).toBe(tx.id);
    expect(await getBalance(prisma, userId)).toBe(145000);
    expect((await getPeriodSummary(prisma, userId, "2026-12-01", "2026-12-31")).totals.REVENU_PRO).toBe(45000);
    const log = await prisma.securityEvent.findFirstOrThrow({ where: { userId, type: "TRANSACTION_CORRECTED" } });
    expect(log.detail).toContain("50000 → 45000");
    await expect(correctTransaction(prisma, userId, tx.id, { amount: 1, date: "2026-12-06", categoryId: client.id })).rejects.toThrow();
  });

  it("une correction invalide ne laisse aucune trace partielle", async () => {
    const client = await category(userId, "Paiement client");
    const tx = await addTransaction(prisma, userId, { direction: "IN", amount: 50000, date: "2026-12-05", categoryId: client.id });
    await expect(
      correctTransaction(prisma, userId, tx.id, { amount: 0, date: "2026-12-06", categoryId: client.id }),
    ).rejects.toThrow(WalletError);
    expect(await prisma.transaction.findFirst({ where: { reversesId: tx.id } })).toBeNull();
    expect(await getBalance(prisma, userId)).toBe(150000);
  });

  it("le solde d'ouverture ne s'annule pas depuis la liste des opérations", async () => {
    const opening = await prisma.transaction.findFirstOrThrow({ where: { userId, kind: "OPENING" } });
    await expect(reverseTransaction(prisma, userId, opening.id, "x")).rejects.toThrow("paramètres");
  });

  it("refuse d'annuler l'opération d'un autre utilisateur", async () => {
    const other = await createOwner("autre@test.local");
    const cat = await category(other.id, "Transport");
    const tx = await addTransaction(prisma, other.id, { direction: "OUT", amount: 1000, date: "2026-12-05", categoryId: cat.id });
    await expect(reverseTransaction(prisma, userId, tx.id, "intrusion")).rejects.toThrow("introuvable");
  });
});

describe("catégories", () => {
  it("crée, renomme et désactive ; refuse doublons et catégories système", async () => {
    const cat = await createCategory(prisma, userId, { name: "Hébergement web", group: "DEPENSE_PRO" });
    expect(cat.direction).toBe("OUT");
    await expect(createCategory(prisma, userId, { name: "hébergement WEB", group: "DEPENSE_PRO" })).rejects.toThrow("déjà");
    await renameCategory(prisma, userId, cat.id, "Hébergement");
    await setCategoryActive(prisma, userId, cat.id, false);
    expect(await prisma.category.findUniqueOrThrow({ where: { id: cat.id } })).toMatchObject({ name: "Hébergement", active: false });

    const salaire = await category(userId, "Salaire");
    await expect(renameCategory(prisma, userId, salaire.id, "Autre")).rejects.toThrow("système");
    await expect(createCategory(prisma, userId, { name: "X ouverture", group: "OUVERTURE" })).rejects.toThrow("réservé");
  });
});
