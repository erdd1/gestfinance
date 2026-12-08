import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  EnvelopeError,
  allocateFree,
  applyAllocation,
  budgetReport,
  buildProposal,
  cancelAllocation,
  contributeToGoal,
  createBudget,
  createGoal,
  getAllocationOverview,
  listEnvelopes,
  listGoals,
  orderReserve,
  pendingReceipts,
  refuseAllocation,
  releaseToFree,
  saveProfile,
  setupEnvelopes,
  transferBetween,
  updateEnvelope,
  withdrawForExpense,
  withdrawFromGoal,
} from "@/lib/envelopes/service";
import { addCharge, createClient, createOrder, getOrder, payCharge, recordPayment } from "@/lib/orders/service";
import { addTransaction, correctTransaction, getBalance, reverseTransaction, setOpeningBalance } from "@/lib/wallet/service";
import { category, createOwner, prisma, resetDb } from "./helpers";

let userId: string;

beforeEach(async () => {
  await resetDb();
  userId = (await createOwner()).id;
  await setOpeningBalance(prisma, userId, 200000, "2026-12-01");
  await setupEnvelopes(prisma, userId);
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function env(kind: string) {
  return prisma.envelope.findFirstOrThrow({ where: { userId, kind: kind as never } });
}

async function balances() {
  return Object.fromEntries((await listEnvelopes(prisma, userId)).map((e) => [e.kind, e.balance]));
}

describe("enveloppes : affectation interne, jamais de l'argent en plus", () => {
  it("mise en place : 7 enveloppes vides et un profil Standard à 100 %", async () => {
    const envelopes = await listEnvelopes(prisma, userId);
    expect(envelopes).toHaveLength(7);
    const profile = await prisma.allocationProfile.findFirstOrThrow({ where: { userId }, include: { rules: true } });
    expect(profile).toMatchObject({ name: "Standard", isDefault: true });
    expect(profile.rules.reduce((s, r) => s + r.value, 0)).toBe(100);
    await setupEnvelopes(prisma, userId); // idempotent
    expect(await prisma.envelope.count({ where: { userId } })).toBe(7);
  });

  it("affecter ne change pas le solde Wallet ; libre = Wallet − affecté", async () => {
    await allocateFree(prisma, userId, { envelopeId: (await env("SECURITE")).id, amount: 50000, date: "2026-12-02" });
    const o = await getAllocationOverview(prisma, userId);
    expect(o).toMatchObject({ wallet: 200000, allocated: 50000, free: 150000 });
    expect(await getBalance(prisma, userId)).toBe(200000);
  });

  it("refuse d'affecter plus que l'argent non réservé", async () => {
    await expect(allocateFree(prisma, userId, { envelopeId: (await env("SECURITE")).id, amount: 250000, date: "2026-12-02" })).rejects.toThrow("argent non réservé");
  });

  it("les transferts entre enveloppes ne sont ni revenus ni dépenses ; une enveloppe ne devient jamais négative", async () => {
    const secu = await env("SECURITE");
    const epargne = await env("EPARGNE");
    await allocateFree(prisma, userId, { envelopeId: secu.id, amount: 50000, date: "2026-12-02" });
    await transferBetween(prisma, userId, { fromId: secu.id, toId: epargne.id, amount: 20000, date: "2026-12-03" });
    expect(await balances()).toMatchObject({ SECURITE: 30000, EPARGNE: 20000 });
    expect(await getBalance(prisma, userId)).toBe(200000);
    await expect(transferBetween(prisma, userId, { fromId: secu.id, toId: epargne.id, amount: 40000, date: "2026-12-03" })).rejects.toThrow(EnvelopeError);
    await expect(releaseToFree(prisma, userId, { envelopeId: epargne.id, amount: 30000, date: "2026-12-03" })).rejects.toThrow(EnvelopeError);
    await releaseToFree(prisma, userId, { envelopeId: epargne.id, amount: 20000, date: "2026-12-03" });
    expect((await getAllocationOverview(prisma, userId)).free).toBe(170000);
  });

  it("une enveloppe ne se désactive qu'une fois vide", async () => {
    const secu = await env("SECURITE");
    await allocateFree(prisma, userId, { envelopeId: secu.id, amount: 1000, date: "2026-12-02" });
    await expect(updateEnvelope(prisma, userId, secu.id, { name: secu.name, active: false })).rejects.toThrow("Videz");
  });
});

describe("dépense payée depuis une enveloppe (imprévu)", () => {
  it("prélève l'enveloppe, et l'annulation de la dépense rend l'argent à l'enveloppe", async () => {
    const imprevus = await env("IMPREVUS");
    await allocateFree(prisma, userId, { envelopeId: imprevus.id, amount: 40000, date: "2026-12-02" });
    const tx = await addTransaction(prisma, userId, { direction: "OUT", amount: 25000, date: "2026-12-04", categoryId: (await category(userId, "Imprévu")).id });
    expect(await withdrawForExpense(prisma, userId, { envelopeId: imprevus.id, transactionId: tx.id, amount: tx.amount, date: tx.date, description: "Panne" })).toBe(25000);
    expect((await balances()).IMPREVUS).toBe(15000);
    expect(await getAllocationOverview(prisma, userId)).toMatchObject({ wallet: 175000, allocated: 15000, free: 160000 });

    await reverseTransaction(prisma, userId, tx.id, "erreur");
    expect((await balances()).IMPREVUS).toBe(40000);
  });

  it("ne prélève jamais plus que le solde de l'enveloppe ; la correction reprend le prélèvement", async () => {
    const imprevus = await env("IMPREVUS");
    await allocateFree(prisma, userId, { envelopeId: imprevus.id, amount: 10000, date: "2026-12-02" });
    const cat = await category(userId, "Imprévu");
    const tx = await addTransaction(prisma, userId, { direction: "OUT", amount: 25000, date: "2026-12-04", categoryId: cat.id });
    expect(await withdrawForExpense(prisma, userId, { envelopeId: imprevus.id, transactionId: tx.id, amount: 25000, date: tx.date, description: "x" })).toBe(10000);
    expect((await balances()).IMPREVUS).toBe(0);
    await correctTransaction(prisma, userId, tx.id, { amount: 8000, date: "2026-12-04", categoryId: cat.id });
    expect((await balances()).IMPREVUS).toBe(2000); // 10 000 rendus puis 8 000 reprélevés
  });
});

describe("assistant de répartition sur un acompte", () => {
  async function orderWithDeposit() {
    const clientId = (await createClient(prisma, userId, { name: "Awa" })).id;
    const order = await createOrder(prisma, userId, { clientId, activity: "DEV_WEB", title: "Site", orderDate: "2026-12-02", agreedPrice: 500000, status: "EN_COURS" });
    await addCharge(prisma, userId, order.id, { label: "Intégrateur", categoryId: (await category(userId, "Sous-traitance")).id, plannedAmount: 150000 });
    const pay = await recordPayment(prisma, userId, order.id, { amount: 100000, date: "2026-12-03", categoryId: (await category(userId, "Paiement client")).id });
    return { order, pay };
  }

  it("500 000 convenus, acompte 100 000 : proposition sur 100 000, réserve de charges d'abord (critère de recette)", async () => {
    const { pay } = await orderWithDeposit();
    expect((await pendingReceipts(prisma, userId)).map((t) => t.id)).toEqual([pay.id]);
    const p = await buildProposal(prisma, userId, { transactionId: pay.id });
    expect(p.amount).toBe(100000);
    expect(p.reserve).toEqual({ amount: 30000, unpaidCharges: 150000, alreadyReserved: 0 });
    expect(p.lines[0]).toMatchObject({ name: "Charges / engagements", amount: 30000 });
    const total = p.lines.reduce((s, l) => s + l.amount, 0);
    expect(total + p.free).toBe(100000);
    expect(total).toBeLessThanOrEqual(100000);
  });

  it("accepter (après ajustement) affecte les enveloppes ; l'encaissement n'est plus à répartir et ne peut l'être deux fois", async () => {
    const { pay, order } = await orderWithDeposit();
    const p = await buildProposal(prisma, userId, { transactionId: pay.id });
    const adjusted = p.lines.map((l) => (l.name === "Rémunération personnelle" ? { ...l, amount: 20000 } : l));
    await applyAllocation(prisma, userId, { transactionId: pay.id, profileName: p.profileName, lines: adjusted, date: "2026-12-03" });
    const b = await balances();
    expect(b.ENGAGEMENTS).toBe(30000);
    expect(b.REMUNERATION).toBe(20000);
    expect(await orderReserve(prisma, order.id)).toBe(30000);
    expect(await pendingReceipts(prisma, userId)).toHaveLength(0);
    await expect(applyAllocation(prisma, userId, { transactionId: pay.id, lines: adjusted, date: "2026-12-03" })).rejects.toThrow("déjà");
    expect(await getBalance(prisma, userId)).toBe(300000); // aucune répartition ne crée ni ne déplace d'argent réel
  });

  it("refuse une répartition supérieure au montant reçu", async () => {
    const { pay } = await orderWithDeposit();
    const fonct = await env("FONCTIONNEMENT");
    await expect(applyAllocation(prisma, userId, { transactionId: pay.id, lines: [{ envelopeId: fonct.id, amount: 100001 }], date: "2026-12-03" })).rejects.toThrow("pour 100");
  });

  it("refuser la proposition laisse l'argent non réservé et retire l'encaissement de la liste", async () => {
    const { pay } = await orderWithDeposit();
    await refuseAllocation(prisma, userId, pay.id);
    expect(await pendingReceipts(prisma, userId)).toHaveLength(0);
    expect((await getAllocationOverview(prisma, userId)).allocated).toBe(0);
  });

  it("payer la charge consomme d'abord la réserve de la commande", async () => {
    const { pay, order } = await orderWithDeposit();
    const p = await buildProposal(prisma, userId, { transactionId: pay.id });
    await applyAllocation(prisma, userId, { transactionId: pay.id, lines: p.lines, date: "2026-12-03" });
    const charge = (await getOrder(prisma, userId, order.id))!.chargeLines[0];
    await payCharge(prisma, userId, charge.id, { amount: 50000, date: "2026-12-05" });
    expect(await orderReserve(prisma, order.id)).toBe(0); // 30 000 réservés consommés, 20 000 payés avec l'argent non réservé
    expect((await balances()).ENGAGEMENTS).toBe(0);
    // La réserve suivante tient compte de ce qui reste à payer : 150 000 − 50 000 = 100 000.
    const pay2 = await recordPayment(prisma, userId, order.id, { amount: 400000, date: "2026-12-10", categoryId: (await category(userId, "Paiement client")).id });
    expect((await buildProposal(prisma, userId, { transactionId: pay2.id })).reserve?.amount).toBe(100000);
  });

  it("annuler l'encaissement annule sa répartition ; annuler une répartition vide les enveloppes concernées", async () => {
    const { pay } = await orderWithDeposit();
    const p = await buildProposal(prisma, userId, { transactionId: pay.id });
    await applyAllocation(prisma, userId, { transactionId: pay.id, lines: p.lines, date: "2026-12-03" });
    await reverseTransaction(prisma, userId, pay.id, "chèque refusé");
    expect((await getAllocationOverview(prisma, userId)).allocated).toBe(0);
    expect((await prisma.allocation.findFirstOrThrow({ where: { sourceTransactionId: pay.id } })).status).toBe("ANNULEE");

    const a = await applyAllocation(prisma, userId, { amount: 50000, lines: [{ envelopeId: (await env("EPARGNE")).id, amount: 50000 }], date: "2026-12-04" });
    await cancelAllocation(prisma, userId, a.id);
    expect((await balances()).EPARGNE).toBe(0);
  });

  it("profils : plusieurs profils possibles, total des pourcentages ≤ 100 %", async () => {
    const remu = await env("REMUNERATION");
    const secu = await env("SECURITE");
    await expect(saveProfile(prisma, userId, { name: "Trop", rules: [{ envelopeId: remu.id, mode: "PERCENT", value: 80 }, { envelopeId: secu.id, mode: "PERCENT", value: 30 }] })).rejects.toThrow("110 %");
    const id = await saveProfile(prisma, userId, { name: "Mois difficile", rules: [{ envelopeId: secu.id, mode: "FIXED", value: 20000 }, { envelopeId: remu.id, mode: "PERCENT", value: 50 }] });
    const p = await buildProposal(prisma, userId, { amount: 100000, profileId: id });
    expect(p.lines.map((l) => [l.name, l.amount])).toEqual([["Sécurité", 20000], ["Rémunération personnelle", 50000]]);
    expect(p.free).toBe(30000);
  });
});

describe("objectifs", () => {
  it("contributions manuelles, progression, retrait ; l'argent reste dans le Wallet", async () => {
    const epargne = await env("EPARGNE");
    const goal = await createGoal(prisma, userId, { name: "Nouvel ordinateur", target: 400000, targetDate: "2027-06-30", priority: 1, envelopeId: epargne.id });
    await contributeToGoal(prisma, userId, goal.id, { amount: 100000, date: "2026-12-05" });
    await contributeToGoal(prisma, userId, goal.id, { amount: 50000, date: "2026-12-06" });
    await withdrawFromGoal(prisma, userId, goal.id, { amount: 30000, date: "2026-12-07" });
    const [g] = await listGoals(prisma, userId);
    expect(g).toMatchObject({ saved: 120000, remaining: 280000, percent: 30, reached: false });
    expect((await balances()).EPARGNE).toBe(120000);
    expect(await getBalance(prisma, userId)).toBe(200000);
    await expect(withdrawFromGoal(prisma, userId, goal.id, { amount: 130000, date: "2026-12-07" })).rejects.toThrow("Seulement");
  });
});

describe("budgets", () => {
  it("consommé du mois, seuil à 80 %, dépassement ; les annulations ne comptent pas", async () => {
    const internet = await category(userId, "Internet");
    const transport = await category(userId, "Transport");
    await createBudget(prisma, userId, { name: "Connexion et déplacements", scope: "PRO", amount: 50000, categoryIds: [internet.id, transport.id] });
    await addTransaction(prisma, userId, { direction: "OUT", amount: 25000, date: "2026-12-02", categoryId: internet.id });
    const t = await addTransaction(prisma, userId, { direction: "OUT", amount: 15000, date: "2026-12-03", categoryId: transport.id });
    await addTransaction(prisma, userId, { direction: "OUT", amount: 99000, date: "2026-11-28", categoryId: internet.id }); // mois précédent
    let [b] = await budgetReport(prisma, userId, "2026-12-10");
    expect(b).toMatchObject({ consumed: 40000, remaining: 10000, percent: 80, level: "SEUIL" });
    await addTransaction(prisma, userId, { direction: "OUT", amount: 20000, date: "2026-12-08", categoryId: transport.id });
    [b] = await budgetReport(prisma, userId, "2026-12-10");
    expect(b).toMatchObject({ consumed: 60000, overrun: 10000, level: "DEPASSE" });
    await reverseTransaction(prisma, userId, t.id, "doublon");
    [b] = await budgetReport(prisma, userId, "2026-12-10");
    expect(b).toMatchObject({ consumed: 45000, level: "SEUIL" });
  });

  it("budgets personnels et professionnels restent séparés", async () => {
    await expect(
      createBudget(prisma, userId, { name: "Mélange", scope: "PRO", amount: 10000, categoryIds: [(await category(userId, "Dépense personnelle")).id] }),
    ).rejects.toThrow("séparés");
    await createBudget(prisma, userId, { name: "Perso", scope: "PERSO", amount: 10000, categoryIds: [(await category(userId, "Dépense personnelle")).id] });
  });

  it("report du reste non consommé du mois précédent", async () => {
    const internet = await category(userId, "Internet");
    const b = await createBudget(prisma, userId, { name: "Internet", scope: "PRO", amount: 30000, categoryIds: [internet.id], carryOver: true });
    await prisma.budget.update({ where: { id: b.id }, data: { createdAt: new Date("2026-11-01T00:00:00Z") } });
    await addTransaction(prisma, userId, { direction: "OUT", amount: 20000, date: "2026-11-15", categoryId: internet.id });
    const [r] = await budgetReport(prisma, userId, "2026-12-10");
    expect(r).toMatchObject({ carried: 10000, available: 40000 });
  });
});
