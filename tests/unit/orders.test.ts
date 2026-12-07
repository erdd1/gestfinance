import { describe, expect, it } from "vitest";
import {
  deliveryLate,
  margins,
  netPaid,
  netSpent,
  orderMoney,
  paymentLate,
  progress,
  stepLate,
  summarizeCharges,
} from "@/lib/orders/calc";
import { totalsByGroup } from "@/lib/wallet/calc";

describe("paiements d'une commande", () => {
  it("commande 500 000, acompte 100 000 : encaissé 100 000, reste 400 000 (critère de recette)", () => {
    const m = orderMoney(500000, netPaid([{ direction: "IN", amount: 100000 }]), "EN_COURS");
    expect(m).toEqual({ agreed: 500000, paid: 100000, remaining: 400000, overpaid: 0, status: "PARTIEL" });
  });

  it("annulation et remboursement réduisent l'encaissé", () => {
    expect(netPaid([{ direction: "IN", amount: 100000 }, { direction: "OUT", amount: 100000 }])).toBe(0);
    expect(netPaid([{ direction: "IN", amount: 300000 }, { direction: "OUT", amount: 50000 }])).toBe(250000);
  });

  it("statuts de paiement et trop-perçu", () => {
    expect(orderMoney(100000, 0, "EN_COURS").status).toBe("NON_PAYE");
    expect(orderMoney(100000, 100000, "EN_COURS").status).toBe("PAYE");
    expect(orderMoney(100000, 120000, "TERMINEE")).toMatchObject({ remaining: 0, overpaid: 20000, status: "PAYE" });
  });

  it("une commande annulée ou au stade de devis ne crée pas de créance", () => {
    expect(orderMoney(500000, 0, "DEVIS").remaining).toBe(0);
    expect(orderMoney(500000, 100000, "ANNULEE")).toMatchObject({ remaining: 0, overpaid: 100000 });
  });

  it("terminer une commande ne la rend pas payée", () => {
    expect(orderMoney(500000, 100000, "TERMINEE")).toMatchObject({ remaining: 400000, status: "PARTIEL" });
  });
});

describe("charges prévues et réelles", () => {
  it("calcule budget, réel, écart en FCFA et en %", () => {
    const s = summarizeCharges([
      { planned: 100000, actual: 120000 },
      { planned: 50000, actual: 30000 },
      { planned: 0, actual: 10000 }, // imprévu
    ]);
    expect(s).toEqual({ planned: 150000, actual: 160000, variance: 10000, variancePct: 7, overBudget: true });
  });

  it("le réel d'une charge tient compte des annulations", () => {
    expect(netSpent([{ direction: "OUT", amount: 50000 }, { direction: "IN", amount: 50000 }, { direction: "OUT", amount: 45000 }])).toBe(45000);
  });

  it("marges prévue, réelle et de trésorerie", () => {
    const charges = summarizeCharges([{ planned: 150000, actual: 180000 }]);
    expect(margins(500000, 100000, charges)).toEqual({ plannedMargin: 350000, actualMargin: 320000, cashMargin: -80000 });
  });
});

describe("étapes et retards", () => {
  it("progression d'une prestation à cinq étapes (critère de recette)", () => {
    const steps = ["TERMINEE", "TERMINEE", "EN_COURS", "A_FAIRE", "BLOQUEE"].map((status) => ({ status: status as never }));
    expect(progress(steps)).toBe(40);
    expect(progress([])).toBeNull();
  });

  it("détecte l'étape dont l'échéance est dépassée (critère de recette)", () => {
    expect(stepLate({ status: "EN_COURS", dueDate: "2026-12-01" }, "2026-12-07")).toBe(true);
    expect(stepLate({ status: "TERMINEE", dueDate: "2026-12-01" }, "2026-12-07")).toBe(false);
    expect(stepLate({ status: "A_FAIRE", dueDate: "2026-12-07" }, "2026-12-07")).toBe(false);
    expect(stepLate({ status: "A_FAIRE", dueDate: null }, "2026-12-07")).toBe(false);
  });

  it("livraison et paiement en retard", () => {
    expect(deliveryLate({ status: "EN_COURS", dueDate: "2026-12-01" }, "2026-12-07")).toBe(true);
    expect(deliveryLate({ status: "TERMINEE", dueDate: "2026-12-01" }, "2026-12-07")).toBe(false);
    const m = orderMoney(100000, 40000, "TERMINEE");
    expect(paymentLate(m, "2026-12-01", "2026-12-07")).toBe(true);
    expect(paymentLate(orderMoney(100000, 100000, "TERMINEE"), "2026-12-01", "2026-12-07")).toBe(false);
  });
});

describe("remboursement dans les totaux du Wallet", () => {
  it("un remboursement client réduit les revenus du business", () => {
    const t = totalsByGroup([
      { direction: "IN", amount: 300000, kind: "NORMAL", group: "REVENU_PRO" },
      { direction: "OUT", amount: 50000, kind: "NORMAL", group: "REVENU_PRO" },
    ]);
    expect(t.REVENU_PRO).toBe(250000);
  });
});
