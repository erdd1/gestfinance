import { afterAll, beforeEach, describe, expect, it } from "vitest";
import {
  OrderError,
  activityBreakdown,
  addCharge,
  addStep,
  clientTotals,
  createCatalogItem,
  createClient,
  createOrder,
  deleteCharge,
  getOrder,
  listOrders,
  moveStep,
  payCharge,
  quickSale,
  receivables,
  recordCommission,
  recordPayment,
  refundPayment,
  searchClients,
  setStepStatus,
  updateOrder,
} from "@/lib/orders/service";
import { addTransaction, getBalance, getPeriodSummary, reverseTransaction, setOpeningBalance, correctTransaction } from "@/lib/wallet/service";
import { category, createOwner, prisma, resetDb } from "./helpers";

let userId: string;
let clientId: string;

beforeEach(async () => {
  await resetDb();
  userId = (await createOwner()).id;
  await setOpeningBalance(prisma, userId, 200000, "2026-12-01");
  clientId = (await createClient(prisma, userId, { name: "Awa Ngono", phone: "+237 6 99 12 34 56" })).id;
});

afterAll(async () => {
  await prisma.$disconnect();
});

async function newOrder(price = 500000, extra: Record<string, unknown> = {}) {
  return createOrder(prisma, userId, {
    clientId,
    activity: "DEV_WEB",
    title: "Site vitrine",
    orderDate: "2026-12-02",
    agreedPrice: price,
    status: "EN_COURS",
    ...extra,
  });
}

describe("clients", () => {
  it("se retrouvent par nom ou par numéro, quel que soit le format", async () => {
    await createClient(prisma, userId, { name: "Boutique Mbarga", kind: "ENTREPRISE", whatsapp: "699887766" });
    expect((await searchClients(prisma, userId, "awa")).map((c) => c.name)).toEqual(["Awa Ngono"]);
    expect((await searchClients(prisma, userId, "699 12 34")).map((c) => c.name)).toEqual(["Awa Ngono"]);
    expect((await searchClients(prisma, userId, "887766")).map((c) => c.name)).toEqual(["Boutique Mbarga"]);
  });

  it("refusent un nom vide ou un e-mail invalide", async () => {
    await expect(createClient(prisma, userId, { name: " " })).rejects.toThrow(OrderError);
    await expect(createClient(prisma, userId, { name: "Paul", email: "pas-un-mail" })).rejects.toThrow("e-mail");
  });

  it("un client peut avoir plusieurs commandes ; ses totaux se cumulent (critère de recette)", async () => {
    const a = await newOrder(300000);
    await newOrder(200000);
    await recordPayment(prisma, userId, a.id, { amount: 100000, date: "2026-12-03", categoryId: (await category(userId, "Paiement client")).id });
    const totals = clientTotals(await listOrders(prisma, userId, { clientId }));
    expect(totals).toMatchObject({ billed: 500000, paid: 100000, remaining: 400000 });
  });

  it("un prospect devient client à sa première commande", async () => {
    await newOrder();
    expect((await prisma.client.findUniqueOrThrow({ where: { id: clientId } })).status).toBe("CLIENT");
  });
});

describe("commande et paiements partiels", () => {
  it("500 000 convenus, acompte 100 000 : seul 100 000 entre dans le Wallet (critère de recette)", async () => {
    const order = await newOrder();
    await recordPayment(prisma, userId, order.id, { amount: 100000, date: "2026-12-03", categoryId: (await category(userId, "Paiement client")).id });
    const o = (await getOrder(prisma, userId, order.id))!;
    expect(o.money).toMatchObject({ agreed: 500000, paid: 100000, remaining: 400000, status: "PARTIEL" });
    expect(await getBalance(prisma, userId)).toBe(300000);
    expect((await getPeriodSummary(prisma, userId, "2026-12-01", "2026-12-31")).totals.REVENU_PRO).toBe(100000);
  });

  it("annuler un paiement depuis le Wallet le retire aussi de la commande", async () => {
    const order = await newOrder();
    const pay = await recordPayment(prisma, userId, order.id, { amount: 100000, date: "2026-12-03", categoryId: (await category(userId, "Paiement client")).id });
    await reverseTransaction(prisma, userId, pay.id, "erreur");
    expect((await getOrder(prisma, userId, order.id))!.money.paid).toBe(0);
    expect(await getBalance(prisma, userId)).toBe(200000);
  });

  it("corriger un paiement garde son rattachement à la commande", async () => {
    const order = await newOrder();
    const cat = await category(userId, "Paiement client");
    const pay = await recordPayment(prisma, userId, order.id, { amount: 100000, date: "2026-12-03", categoryId: cat.id });
    await correctTransaction(prisma, userId, pay.id, { amount: 150000, date: "2026-12-03", categoryId: cat.id });
    expect((await getOrder(prisma, userId, order.id))!.money).toMatchObject({ paid: 150000, remaining: 350000 });
  });

  it("rembourse sans dépasser l'encaissé, et le remboursement réduit les revenus du business", async () => {
    const order = await newOrder(100000);
    await recordPayment(prisma, userId, order.id, { amount: 100000, date: "2026-12-03", categoryId: (await category(userId, "Paiement client")).id });
    await expect(refundPayment(prisma, userId, order.id, { amount: 150000, date: "2026-12-04" })).rejects.toThrow("supérieur");
    await refundPayment(prisma, userId, order.id, { amount: 30000, date: "2026-12-04" });
    expect((await getOrder(prisma, userId, order.id))!.money).toMatchObject({ paid: 70000, remaining: 30000 });
    expect((await getPeriodSummary(prisma, userId, "2026-12-01", "2026-12-31")).totals.REVENU_PRO).toBe(70000);
    expect(await getBalance(prisma, userId)).toBe(270000);
  });

  it("la catégorie de remboursement n'est pas utilisable hors commande", async () => {
    const refund = await prisma.category.findFirstOrThrow({ where: { userId, code: "REMBOURSEMENT_CLIENT" } });
    await expect(
      addTransaction(prisma, userId, { direction: "OUT", amount: 1000, date: "2026-12-04", categoryId: refund.id }),
    ).rejects.toThrow("depuis la commande");
  });

  it("refuse un paiement sur une commande annulée ou d'un autre utilisateur", async () => {
    const order = await newOrder(100000, { status: "ANNULEE" });
    const cat = await category(userId, "Paiement client");
    await expect(recordPayment(prisma, userId, order.id, { amount: 1000, date: "2026-12-03", categoryId: cat.id })).rejects.toThrow("annulée");
    const other = await createOwner("autre@test.local");
    await expect(recordPayment(prisma, other.id, order.id, { amount: 1000, date: "2026-12-03", categoryId: cat.id })).rejects.toThrow("introuvable");
  });

  it("trace les changements de prix, de délai et de statut ; terminer ne vaut pas paiement", async () => {
    const order = await newOrder();
    await updateOrder(prisma, userId, order.id, {
      activity: "DEV_WEB",
      title: "Site vitrine",
      orderDate: "2026-12-02",
      agreedPrice: 550000,
      dueDate: "2026-12-20",
      status: "TERMINEE",
    });
    const o = (await getOrder(prisma, userId, order.id))!;
    const change = o.events.find((e) => e.detail.startsWith("Prix"))!;
    expect(change.detail).toContain("Prix : 500 000 FCFA → 550 000 FCFA");
    expect(change.detail).toContain("Livraison prévue : — → 2026-12-20");
    expect(change.detail).toContain("Terminée / livrée");
    expect(o.deliveredAt).not.toBeNull();
    expect(o.money.status).toBe("NON_PAYE");
  });
});

describe("étapes", () => {
  it("cinq étapes : progression et alerte d'échéance dépassée (critère de recette)", async () => {
    const order = await newOrder();
    const titles = ["Cahier des charges", "Maquettes", "Développement", "Tests", "Mise en ligne"];
    const steps = [];
    for (const [i, title] of titles.entries()) {
      steps.push(await addStep(prisma, userId, order.id, { title, dueDate: `2026-12-${String(5 + i * 5).padStart(2, "0")}` }));
    }
    await setStepStatus(prisma, userId, steps[0].id, "TERMINEE");
    await setStepStatus(prisma, userId, steps[1].id, "TERMINEE");
    const o = (await getOrder(prisma, userId, order.id, "2026-12-12"))!;
    expect(o.progress).toBe(40);
    expect(o.lateSteps).toBe(0); // échéances du 5 et du 10 : étapes terminées
    const later = (await getOrder(prisma, userId, order.id, "2026-12-16"))!;
    expect(later.lateSteps).toBe(1); // « Développement » due le 15
    expect(later.steps.find((s) => s.late)?.title).toBe("Développement");
  });

  it("le modèle d'étapes du catalogue est copié dans la commande, et l'ordre est modifiable", async () => {
    const item = await createCatalogItem(prisma, userId, {
      name: "Application mobile",
      activity: "DEV_MOBILE",
      indicativePrice: 1500000,
      stepTemplate: "Analyse\nDesign\n\nDéveloppement\nPublication",
    });
    const order = await createOrder(prisma, userId, {
      clientId,
      catalogItemId: item.id,
      activity: "DEV_MOBILE",
      title: "App de livraison",
      orderDate: "2026-12-02",
      agreedPrice: 1200000,
    });
    let o = (await getOrder(prisma, userId, order.id))!;
    expect(o.steps.map((s) => s.title)).toEqual(["Analyse", "Design", "Développement", "Publication"]);
    await moveStep(prisma, userId, o.steps[2].id, "up");
    o = (await getOrder(prisma, userId, order.id))!;
    expect(o.steps.map((s) => s.title)).toEqual(["Analyse", "Développement", "Design", "Publication"]);
    expect(o.agreedPrice).toBe(1200000); // prix convenu propre à la commande
  });
});

describe("charges prévues et réelles", () => {
  it("une sortie de 50 000 rattachée à une charge diminue le Wallet et compte dans le réel (critère de recette)", async () => {
    const order = await newOrder();
    const sousTraitance = await category(userId, "Sous-traitance");
    const charge = await addCharge(prisma, userId, order.id, { label: "Intégrateur", categoryId: sousTraitance.id, plannedAmount: 40000 });
    await payCharge(prisma, userId, charge.id, { amount: 50000, date: "2026-12-05" });
    expect(await getBalance(prisma, userId)).toBe(150000);
    const o = (await getOrder(prisma, userId, order.id))!;
    expect(o.charges).toMatchObject({ planned: 40000, actual: 50000, variance: 10000, variancePct: 25, overBudget: true });
    // Pas de double comptage : la dépense apparaît une seule fois dans les dépenses pro.
    expect((await getPeriodSummary(prisma, userId, "2026-12-01", "2026-12-31")).totals.DEPENSE_PRO).toBe(50000);
    // Payée, la charge ne compte pas comme un paiement client.
    expect(o.money.paid).toBe(0);
  });

  it("imprévu ajouté après coup, marges prévue/réelle après livraison", async () => {
    const order = await newOrder(300000);
    const materiel = await category(userId, "Matériel");
    const imprevu = await category(userId, "Imprévu");
    const c1 = await addCharge(prisma, userId, order.id, { label: "Licence", categoryId: materiel.id, plannedAmount: 60000 });
    await payCharge(prisma, userId, c1.id, { amount: 60000, date: "2026-12-05" });
    const c2 = await addCharge(prisma, userId, order.id, { label: "Panne serveur", categoryId: imprevu.id, plannedAmount: 0, unplanned: true });
    await payCharge(prisma, userId, c2.id, { amount: 25000, date: "2026-12-06" });
    await recordPayment(prisma, userId, order.id, { amount: 300000, date: "2026-12-10", categoryId: (await category(userId, "Paiement client")).id });
    const o = (await getOrder(prisma, userId, order.id))!;
    expect(o.margins).toEqual({ plannedMargin: 240000, actualMargin: 215000, cashMargin: 215000 });
    expect(o.chargeLines.find((l) => l.label === "Panne serveur")?.unplanned).toBe(true);
  });

  it("refuse de supprimer une charge qui a des dépenses, et une catégorie de revenu comme charge", async () => {
    const order = await newOrder();
    const materiel = await category(userId, "Matériel");
    const c = await addCharge(prisma, userId, order.id, { label: "Licence", categoryId: materiel.id, plannedAmount: 10000 });
    await payCharge(prisma, userId, c.id, { amount: 10000, date: "2026-12-05" });
    await expect(deleteCharge(prisma, userId, c.id)).rejects.toThrow("rattachées");
    await expect(
      addCharge(prisma, userId, order.id, { label: "X", categoryId: (await category(userId, "Salaire")).id, plannedAmount: 1 }),
    ).rejects.toThrow("invalide");
  });
});

describe("vente directe et commission", () => {
  it("vente de gadget : prix, coût et paiement partiel en une saisie, sans stock", async () => {
    const order = await quickSale(prisma, userId, {
      clientId,
      title: "Écouteurs Bluetooth",
      date: "2026-12-04",
      price: 25000,
      cost: 15000,
      costCategoryId: (await category(userId, "Matériel")).id,
      received: 20000,
      revenueCategoryId: (await category(userId, "Vente de gadget")).id,
    });
    const o = (await getOrder(prisma, userId, order.id))!;
    expect(o).toMatchObject({ activity: "VENTE_PRODUIT", status: "TERMINEE" });
    expect(o.money).toMatchObject({ paid: 20000, remaining: 5000 });
    expect(o.margins.actualMargin).toBe(10000);
    expect(await getBalance(prisma, userId)).toBe(205000);
  });

  it("une vente invalide n'enregistre rien (tout ou rien)", async () => {
    await expect(
      quickSale(prisma, userId, {
        clientId,
        title: "Chargeur",
        date: "2026-12-04",
        price: 10000,
        received: 5000,
        revenueCategoryId: (await category(userId, "Internet")).id, // pas une catégorie de revenu
      }),
    ).rejects.toThrow(OrderError);
    expect(await prisma.order.count()).toBe(0);
    expect(await getBalance(prisma, userId)).toBe(200000);
  });

  it("commission de mise en relation enregistrée sans stock ni suivi de la vente tierce (critère de recette)", async () => {
    const order = await recordCommission(prisma, userId, {
      clientId,
      title: "Vente d'un terrain à Odza",
      date: "2026-12-05",
      expected: 150000,
      received: 150000,
      revenueCategoryId: (await category(userId, "Commission de mise en relation")).id,
    });
    const o = (await getOrder(prisma, userId, order.id))!;
    expect(o).toMatchObject({ activity: "COMMISSION" });
    expect(o.money.status).toBe("PAYE");
    expect(o.steps).toHaveLength(0);
  });
});

describe("indicateurs", () => {
  it("créances, retards et rentabilité par activité cohérents", async () => {
    const paiement = await category(userId, "Paiement client");
    const a = await newOrder(500000, { paymentDueDate: "2026-12-05", dueDate: "2026-12-06" });
    await recordPayment(prisma, userId, a.id, { amount: 100000, date: "2026-12-03", categoryId: paiement.id });
    const c = await addCharge(prisma, userId, a.id, { label: "Hébergement", categoryId: (await category(userId, "Internet")).id, plannedAmount: 20000 });
    await payCharge(prisma, userId, c.id, { amount: 30000, date: "2026-12-04" });
    await recordCommission(prisma, userId, {
      clientId,
      title: "Mise en relation",
      date: "2026-12-05",
      expected: 50000,
      received: 50000,
      revenueCategoryId: (await category(userId, "Commission de mise en relation")).id,
    });
    await addTransaction(prisma, userId, { direction: "IN", amount: 10000, date: "2026-12-05", categoryId: (await category(userId, "Vente de gadget")).id });

    const r = receivables(await listOrders(prisma, userId, {}, "2026-12-07"));
    expect(r).toMatchObject({ total: 400000, overdueTotal: 400000, overdueCount: 1, openOrders: 1, lateDeliveries: 1, overBudgetOrders: 1 });

    const rows = await activityBreakdown(prisma, userId, "2026-12-01", "2026-12-31");
    expect(rows).toEqual([
      { activity: "DEV_WEB", revenue: 100000, directCosts: 30000, margin: 70000 },
      { activity: "COMMISSION", revenue: 50000, directCosts: 0, margin: 50000 },
      { activity: null, revenue: 10000, directCosts: 0, margin: 10000 },
    ]);
    // Les totaux par activité correspondent aux revenus du business du tableau de bord.
    const summary = await getPeriodSummary(prisma, userId, "2026-12-01", "2026-12-31");
    expect(rows.reduce((s, r) => s + r.revenue, 0)).toBe(summary.totals.REVENU_PRO);
  });
});
