import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { addCharge, addStep, createCatalogItem, createClient, createOrder, payCharge, quickSale, recordCommission, recordPayment, updateOrder } from "@/lib/orders/service";
import { addTransaction, setOpeningBalance } from "@/lib/wallet/service";
import { allocateFree, createBudget, releaseToFree, setupEnvelopes } from "@/lib/envelopes/service";
import { cancelFollowUp, clientContactSummary, completeFollowUp, createFollowUp, listFollowUps, setCatalogFollowUpDays } from "@/lib/pilotage/followups";
import { createFeedback, feedbackStats, listFeedback } from "@/lib/pilotage/feedback";
import { computeAlerts, markRead, syncAlerts, unreadCount } from "@/lib/pilotage/alerts";
import { buildMonthlyReport, ensureMonthlyReports, getMonthlyReport } from "@/lib/pilotage/report";
import { getHealth } from "@/lib/pilotage/health";
import { category, createOwner, prisma, resetDb } from "./helpers";

let userId: string;
let clientId: string;

beforeEach(async () => {
  await resetDb();
  userId = (await createOwner()).id;
  await setOpeningBalance(prisma, userId, 200000, "2026-11-01");
  clientId = (await createClient(prisma, userId, { name: "Awa Ngono" })).id;
});

afterAll(async () => {
  await prisma.$disconnect();
});

const order = (extra: Record<string, unknown> = {}) =>
  createOrder(prisma, userId, { clientId, activity: "DEV_WEB", title: "Site vitrine", orderDate: "2026-12-01", agreedPrice: 300000, status: "EN_COURS", ...extra });

const deliver = (id: string, extra: Record<string, unknown> = {}) =>
  updateOrder(prisma, userId, id, { activity: "DEV_WEB", title: "Site vitrine", orderDate: "2026-12-01", agreedPrice: 300000, status: "TERMINEE", ...extra });

describe("relances après une prestation", () => {
  it("la livraison programme J+2, J+7, J+30, J+60 une seule fois", async () => {
    const o = await order();
    await deliver(o.id);
    const delivered = (await prisma.order.findUniqueOrThrow({ where: { id: o.id } })).deliveredAt!.toISOString().slice(0, 10);
    let list = await listFollowUps(prisma, userId, { orderId: o.id });
    expect(list).toHaveLength(4);
    expect(list[0].objective).toMatch(/^J\+2 — /);
    expect(list[0].dueIso > delivered).toBe(true);
    // Repasser en cours puis livrer à nouveau ne duplique pas les relances.
    await deliver(o.id, { status: "EN_COURS" });
    await deliver(o.id);
    list = await listFollowUps(prisma, userId, { orderId: o.id });
    expect(list).toHaveLength(4);
  });

  it("calendrier propre à la prestation du catalogue ; pas de relance pour une commission ; vente directe livrée = relances", async () => {
    const item = await createCatalogItem(prisma, userId, { name: "Application", activity: "DEV_MOBILE" });
    await setCatalogFollowUpDays(prisma, userId, item.id, [3, 90]);
    const o = await order({ catalogItemId: item.id });
    await deliver(o.id);
    expect((await listFollowUps(prisma, userId, { orderId: o.id })).map((f) => f.objective.split(" ")[0])).toEqual(["J+3", "J+90"]);

    const c = await recordCommission(prisma, userId, { clientId, title: "Terrain", date: "2026-12-02", expected: 50000, revenueCategoryId: (await category(userId, "Commission de mise en relation")).id });
    expect(await listFollowUps(prisma, userId, { orderId: c.id })).toHaveLength(0);

    const v = await quickSale(prisma, userId, { clientId, title: "Écouteurs", date: "2026-12-02", price: 20000, revenueCategoryId: (await category(userId, "Vente de gadget")).id });
    expect(await listFollowUps(prisma, userId, { orderId: v.id })).toHaveLength(4);
  });

  it("après le contact : date, canal, résultat, prochaine action et relance suivante ; dernier contact du client", async () => {
    const f = await createFollowUp(prisma, userId, { clientId, dueDate: "2026-12-05", objective: "Prendre des nouvelles" });
    await completeFollowUp(prisma, userId, f.id, { date: "2026-12-06", channel: "WhatsApp", result: "Très contente, veut un logo", nextAction: "Envoyer un devis logo", nextDate: "2026-12-10" });
    const list = await listFollowUps(prisma, userId, { clientId }, "2026-12-07");
    expect(list.map((x) => [x.status, x.bucket])).toEqual([["FAITE", "FAITE"], ["A_FAIRE", "A_VENIR"]]);
    expect(await clientContactSummary(prisma, userId, clientId)).toEqual({
      lastContact: { date: "2026-12-06", channel: "WhatsApp", result: "Très contente, veut un logo" },
      nextFollowUp: { date: "2026-12-10", objective: "Envoyer un devis logo" },
    });
    await expect(completeFollowUp(prisma, userId, f.id, { date: "2026-12-06", channel: "", result: "encore" })).rejects.toThrow("déjà");
    await cancelFollowUp(prisma, userId, list[1].id);
  });
});

describe("retours clients", () => {
  it("plusieurs commandes d'un client, des retours distincts pour chacune (critère de recette)", async () => {
    const a = await order({ title: "Site vitrine" });
    const b = await order({ title: "Application mobile", activity: "DEV_MOBILE" });
    await createFeedback(prisma, userId, { orderId: a.id, date: "2026-12-05", type: "SATISFACTION", comment: "Très bon travail", rating: 5 });
    await createFeedback(prisma, userId, { orderId: b.id, date: "2026-12-06", type: "RECLAMATION", comment: "Bug à la connexion", rating: 2, action: "Corriger le bug", actionDueDate: "2026-12-10" });
    expect((await listFeedback(prisma, userId, { orderId: a.id })).map((f) => f.type)).toEqual(["SATISFACTION"]);
    const forB = await listFeedback(prisma, userId, { orderId: b.id });
    expect(forB[0]).toMatchObject({ type: "RECLAMATION", actionStatus: "A_FAIRE", actionOwner: "Propriétaire" });
    expect(await listFeedback(prisma, userId, { clientId })).toHaveLength(2);
    expect(await listFeedback(prisma, userId, { activity: "DEV_MOBILE" })).toHaveLength(1);
    expect(await listFeedback(prisma, userId, { openActions: true })).toHaveLength(1);
    const stats = feedbackStats((await listFeedback(prisma, userId)).map((f) => ({ ...f, prestation: f.order?.title ?? null })));
    expect(stats).toMatchObject({ total: 2, avgRating: 3.5, problemCount: 1, openActions: 1 });
  });

  it("refuse une note hors 1–5 ou un commentaire vide", async () => {
    await expect(createFeedback(prisma, userId, { clientId, date: "2026-12-05", type: "SATISFACTION", comment: "ok", rating: 6 })).rejects.toThrow("1 à 5");
    await expect(createFeedback(prisma, userId, { clientId, date: "2026-12-05", type: "SATISFACTION", comment: " " })).rejects.toThrow("commentaire");
  });
});

describe("alertes et notifications", () => {
  it("détecte étape, livraison et paiement en retard, dépense au-delà du prévu, budget, relance — et ne notifie qu'une fois", async () => {
    const o = await order({ dueDate: "2026-12-04", paymentDueDate: "2026-12-05" });
    await addStep(prisma, userId, o.id, { title: "Maquettes", dueDate: "2026-12-03" });
    await recordPayment(prisma, userId, o.id, { amount: 100000, date: "2026-12-02", categoryId: (await category(userId, "Paiement client")).id });
    const charge = await addCharge(prisma, userId, o.id, { label: "Hébergement", categoryId: (await category(userId, "Internet")).id, plannedAmount: 10000 });
    await payCharge(prisma, userId, charge.id, { amount: 15000, date: "2026-12-03" });
    const transport = await category(userId, "Transport");
    await createBudget(prisma, userId, { name: "Transport", scope: "PRO", amount: 20000, categoryIds: [transport.id] });
    await addTransaction(prisma, userId, { direction: "OUT", amount: 25000, date: "2026-12-04", categoryId: transport.id });
    await createFollowUp(prisma, userId, { clientId, dueDate: "2026-12-06", objective: "Proposer la maintenance" });

    const types = (await computeAlerts(prisma, userId, "2026-12-07")).map((a) => a.type).sort();
    expect(types).toEqual(["BUDGET_DEPASSE", "CHARGE_DEPASSEE", "ETAPE_RETARD", "LIVRAISON_RETARD", "PAIEMENT_RETARD", "RELANCE"]);
    const pay = (await computeAlerts(prisma, userId, "2026-12-07")).find((a) => a.type === "PAIEMENT_RETARD")!;
    expect(pay.body).toContain("200 000 FCFA");
    expect(pay.body).toContain("5 décembre 2026");

    const created = await syncAlerts(prisma, userId, "2026-12-07");
    expect(created.length).toBeGreaterThanOrEqual(6);
    const again = await syncAlerts(prisma, userId, "2026-12-07");
    expect(again.filter((n) => n.type !== "BILAN")).toHaveLength(0);
    expect(await unreadCount(prisma, userId)).toBe(created.length);
    await markRead(prisma, userId);
    expect(await unreadCount(prisma, userId)).toBe(0);
  });

  it("épargne en baisse et réserve sous son seuil ; aucune alerte pour les objectifs", async () => {
    await setupEnvelopes(prisma, userId);
    const epargne = await prisma.envelope.findFirstOrThrow({ where: { userId, kind: "EPARGNE" } });
    await prisma.envelope.update({ where: { id: epargne.id }, data: { alertThreshold: 50000 } });
    await allocateFree(prisma, userId, { envelopeId: epargne.id, amount: 60000, date: "2026-12-01" });
    await releaseToFree(prisma, userId, { envelopeId: epargne.id, amount: 20000, date: "2026-12-05" });
    const alerts = (await computeAlerts(prisma, userId, "2026-12-07")).filter((a) => a.type === "RESERVE_BAISSE");
    expect(alerts.map((a) => a.title).sort()).toEqual(["Réserve sous le seuil", "Épargne / réserve en baisse"]);
  });
});

describe("bilan mensuel", () => {
  it("le 1er du mois, le bilan du mois écoulé est créé une fois et notifié", async () => {
    const o = await order({ orderDate: "2026-11-05" });
    await recordPayment(prisma, userId, o.id, { amount: 300000, date: "2026-11-10", categoryId: (await category(userId, "Paiement client")).id });
    await addTransaction(prisma, userId, { direction: "IN", amount: 100000, date: "2026-11-28", categoryId: (await category(userId, "Salaire")).id });
    await addTransaction(prisma, userId, { direction: "OUT", amount: 40000, date: "2026-11-15", categoryId: (await category(userId, "Internet")).id });
    await addTransaction(prisma, userId, { direction: "OUT", amount: 30000, date: "2026-11-20", categoryId: (await category(userId, "Dépense personnelle")).id });

    expect(await ensureMonthlyReports(prisma, userId, "2026-12-01")).toEqual(["2026-11"]);
    expect(await ensureMonthlyReports(prisma, userId, "2026-12-01")).toEqual([]);
    const r = (await getMonthlyReport(prisma, userId, "2026-11"))!.data;
    // Le bilan distingue revenus pro, salaire, sorties, résultat et épargne (critère de recette).
    expect(r.current.totals).toMatchObject({ REVENU_PRO: 300000, SALAIRE: 100000, DEPENSE_PRO: 40000, RETRAIT_PERSO: 30000, OUVERTURE: 200000 });
    expect(r.current).toMatchObject({ totalIn: 400000, totalOut: 70000, businessResult: 260000 });
    expect(r.byActivity).toEqual([{ activity: "DEV_WEB", label: "Développement web", revenue: 300000, directCosts: 0, margin: 300000 }]);
    expect(r.method).toContain("Vision trésorerie");
    expect(r.positives[0]).toContain("260");

    const notifications = await syncAlerts(prisma, userId, "2027-01-01");
    expect(notifications.some((n) => n.key === "bilan:2026-12")).toBe(true);
  });

  it("le bilan d'un mois sans activité reste cohérent", async () => {
    const r = await buildMonthlyReport(prisma, userId, "2026-10", "2026-12-07");
    expect(r.current.totalIn).toBe(0);
    expect(r.risks).toEqual(["Aucun risque particulier détecté."]);
  });
});

describe("indicateur de santé", () => {
  it("calculé sur les données réelles, avec six critères expliqués", async () => {
    const h = await getHealth(prisma, userId, "2026-12-07");
    expect(h.checks).toHaveLength(6);
    expect(["STABLE", "A_SURVEILLER", "FRAGILE"]).toContain(h.level);
  });
});
