import { describe, expect, it } from "vitest";
import { bucket, defaultObjective, parseDays, planFollowUps, validateDays } from "@/lib/pilotage/followups";
import { feedbackStats } from "@/lib/pilotage/feedback";
import { healthIndicator, type HealthInput } from "@/lib/pilotage/health";
import { plainSummary, previousMonth } from "@/lib/pilotage/report";
import { summarize } from "@/lib/wallet/calc";

describe("calendrier de relances", () => {
  it("J+2, J+7, J+30, J+60 à partir de la livraison, avec un objectif proposé", () => {
    expect(planFollowUps("2026-12-07", [2, 7, 30, 60]).map((p) => p.dueDate)).toEqual(["2026-12-09", "2026-12-14", "2027-01-06", "2027-02-05"]);
    expect(defaultObjective(2)).toContain("satisfait");
    expect(defaultObjective(60)).toContain("recommandation");
  });

  it("lit les délais saisis et les valide", () => {
    expect(parseDays("J+2, j+7 30;60")).toEqual([2, 7, 30, 60]);
    expect(validateDays([30, 2, 2])).toEqual([2, 30]);
    expect(() => validateDays([0])).toThrow();
    expect(() => validateDays([Number.NaN])).toThrow();
  });

  it("classe les relances : en retard, aujourd'hui, à venir, faites", () => {
    expect(bucket({ status: "A_FAIRE", dueDate: "2026-12-06" }, "2026-12-07")).toBe("EN_RETARD");
    expect(bucket({ status: "A_FAIRE", dueDate: "2026-12-07" }, "2026-12-07")).toBe("AUJOURDHUI");
    expect(bucket({ status: "A_FAIRE", dueDate: "2026-12-08" }, "2026-12-07")).toBe("A_VENIR");
    expect(bucket({ status: "FAITE", dueDate: "2026-12-01" }, "2026-12-07")).toBe("FAITE");
  });
});

describe("statistiques des retours", () => {
  it("types fréquents, note moyenne, problèmes récurrents, prestations les mieux notées", () => {
    const s = feedbackStats([
      { type: "SATISFACTION", rating: 5, actionStatus: "AUCUNE", prestation: "Site vitrine" },
      { type: "SATISFACTION", rating: 4, actionStatus: "AUCUNE", prestation: "Site vitrine" },
      { type: "RECLAMATION", rating: 2, actionStatus: "A_FAIRE", prestation: "Application mobile" },
      { type: "CORRECTION", rating: null, actionStatus: "FAITE", prestation: "Application mobile" },
    ]);
    expect(s.byType[0]).toEqual({ type: "SATISFACTION", count: 2 });
    expect(s.avgRating).toBe(3.7);
    expect(s.recurrentProblems).toEqual([{ prestation: "Application mobile", count: 2 }]);
    expect(s.bestRated[0]).toEqual({ prestation: "Site vitrine", avg: 4.5, count: 2 });
    expect(s.openActions).toBe(1);
  });
});

describe("indicateur de santé financière", () => {
  const healthy: HealthInput = {
    free: 600000, wallet: 800000, avgMonthlyOut: 300000, unpaidCharges: 100000, reservedForCharges: 100000,
    overdueReceivables: 0, avgMonthlyRevenue: 400000, budgetsOver: 0, recentResult: 500000, revenueLast30: 400000, revenuePrevMonthlyAvg: 380000,
  };

  it("stable quand tous les critères sont au vert, avec une explication par critère", () => {
    const h = healthIndicator(healthy);
    expect(h.level).toBe("STABLE");
    expect(h.checks).toHaveLength(6);
    expect(h.checks.every((c) => c.level === "OK" && c.detail.length > 10)).toBe(true);
  });

  it("à surveiller avec un risque ; fragile avec deux risques ou des enveloppes au-delà du Wallet", () => {
    expect(healthIndicator({ ...healthy, overdueReceivables: 500000 }).level).toBe("A_SURVEILLER");
    expect(healthIndicator({ ...healthy, overdueReceivables: 500000, recentResult: -10000 }).level).toBe("FRAGILE");
    expect(healthIndicator({ ...healthy, free: -1000 }).level).toBe("FRAGILE");
  });

  it("charges à venir non couvertes par la réserve et l'argent non réservé", () => {
    const h = healthIndicator({ ...healthy, free: 50000, unpaidCharges: 300000, reservedForCharges: 100000 });
    expect(h.checks.find((c) => c.label === "Charges à venir")).toMatchObject({ level: "RISQUE" });
  });
});

describe("bilan mensuel", () => {
  it("mois précédent", () => {
    expect(previousMonth("2027-01")).toBe("2026-12");
    expect(previousMonth("2026-03")).toBe("2026-02");
  });

  it("résumé en langage simple : points positifs et risques", () => {
    const current = summarize([
      { direction: "IN", amount: 600000, kind: "NORMAL", group: "REVENU_PRO" },
      { direction: "OUT", amount: 200000, kind: "NORMAL", group: "DEPENSE_PRO" },
      { direction: "OUT", amount: 350000, kind: "NORMAL", group: "RETRAIT_PERSO" },
    ]);
    const previous = summarize([{ direction: "IN", amount: 400000, kind: "NORMAL", group: "REVENU_PRO" }]);
    const s = plainSummary({
      current,
      previous,
      receivables: { total: 100000, overdueTotal: 100000, overdueCount: 1 },
      budgetsOver: [{ name: "Transport", overrun: 5000 }],
      ordersOverBudget: [],
      savingsChange: 50000,
      byActivity: [{ activity: "DEV_WEB", label: "Développement web", revenue: 600000, directCosts: 100000, margin: 500000 }],
    });
    expect(s.positives).toEqual([
      "Le business a dégagé 400 000 FCFA sur le mois (revenus − dépenses pro).",
      "Revenus du business en hausse de 50 % par rapport au mois précédent.",
      "Activité la plus rentable : Développement web (500 000 FCFA).",
      "50 000 FCFA ajoutés à l'épargne et aux réserves.",
    ]);
    expect(s.risks).toEqual([
      "Les dépenses personnelles (350 000 FCFA) dépassent la moitié des revenus du business.",
      "1 paiement(s) client en retard : 100 000 FCFA à relancer.",
      "Budget « Transport » dépassé de 5 000 FCFA.",
    ]);
  });
});
