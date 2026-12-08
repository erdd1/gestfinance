import { describe, expect, it } from "vitest";
import { DEFAULT_ENVELOPES, budgetStatus, chargeReserve, goalProgress, proposeAllocation, unallocated, validateRules } from "@/lib/envelopes/calc";

describe("argent non réservé", () => {
  it("libre = solde Wallet − enveloppes", () => {
    expect(unallocated(500000, [100000, 50000])).toBe(350000);
  });
});

describe("profil proposé par défaut", () => {
  it("totalise 100 % et explique chaque enveloppe", () => {
    expect(DEFAULT_ENVELOPES.reduce((s, e) => s + e.percent, 0)).toBe(100);
    expect(DEFAULT_ENVELOPES.every((e) => e.description.length > 20)).toBe(true);
  });
});

describe("réserve pour charges d'une commande", () => {
  const base = { agreed: 500000, plannedCharges: 150000, unpaidCharges: 150000, alreadyReserved: 0 };

  it("acompte de 100 000 sur 500 000 avec 150 000 de charges : réserve 30 000 (prorata)", () => {
    expect(chargeReserve({ ...base, amount: 100000, paidAfter: 100000 })).toBe(30000);
  });

  it("le paiement qui solde la commande réserve tout ce qui reste à payer", () => {
    expect(chargeReserve({ ...base, amount: 400000, paidAfter: 500000, alreadyReserved: 30000 })).toBe(120000);
  });

  it("ne réserve ni plus que les charges restantes, ni plus que le montant reçu", () => {
    expect(chargeReserve({ ...base, amount: 100000, paidAfter: 100000, unpaidCharges: 20000 })).toBe(20000);
    expect(chargeReserve({ ...base, amount: 10000, paidAfter: 500000 })).toBe(10000);
    expect(chargeReserve({ ...base, amount: 100000, paidAfter: 100000, alreadyReserved: 150000 })).toBe(0);
  });
});

describe("proposition de répartition", () => {
  const rules = [
    { envelopeId: "fonct", mode: "PERCENT" as const, value: 25, position: 0 },
    { envelopeId: "remu", mode: "PERCENT" as const, value: 35, position: 1 },
    { envelopeId: "epargne", mode: "PERCENT" as const, value: 10, position: 2 },
  ];

  it("ne répartit que la somme reçue, jamais le reste à recevoir (critère de recette)", () => {
    // Commande 500 000, acompte 100 000 : la répartition porte sur 100 000 uniquement.
    const p = proposeAllocation({ amount: 100000, rules, reserve: { envelopeId: "engag", amount: 30000 } });
    expect(p.lines).toEqual([
      { envelopeId: "engag", amount: 30000, reason: "réserve pour les charges de la commande" },
      { envelopeId: "fonct", amount: 17500, reason: "25 %" },
      { envelopeId: "remu", amount: 24500, reason: "35 %" },
      { envelopeId: "epargne", amount: 7000, reason: "10 %" },
    ]);
    expect(p.lines.reduce((s, l) => s + l.amount, 0) + p.free).toBe(100000);
    expect(p.free).toBe(21000);
  });

  it("applique les montants fixes par priorité, sans dépasser le montant reçu", () => {
    const p = proposeAllocation({
      amount: 50000,
      rules: [
        { envelopeId: "secu", mode: "FIXED", value: 40000, position: 0 },
        { envelopeId: "remu", mode: "FIXED", value: 30000, position: 1 },
      ],
    });
    expect(p.lines).toEqual([
      { envelopeId: "secu", amount: 40000, reason: "montant fixe" },
      { envelopeId: "remu", amount: 10000, reason: "montant fixe" },
    ]);
    expect(p.free).toBe(0);
  });

  it("arrondit vers le bas : jamais plus que reçu", () => {
    const p = proposeAllocation({ amount: 1001, rules: [{ envelopeId: "a", mode: "PERCENT", value: 50, position: 0 }, { envelopeId: "b", mode: "PERCENT", value: 50, position: 1 }] });
    expect(p.lines.map((l) => l.amount)).toEqual([500, 500]);
    expect(p.free).toBe(1);
  });

  it("refuse un profil dont les pourcentages dépassent 100 %", () => {
    expect(validateRules([{ mode: "PERCENT", value: 60 }, { mode: "PERCENT", value: 50 }])).toContain("110 %");
    expect(validateRules([{ mode: "PERCENT", value: 60 }, { mode: "FIXED", value: 500000 }])).toBeNull();
    expect(validateRules([{ mode: "PERCENT", value: 120 }])).not.toBeNull();
  });
});

describe("objectifs", () => {
  it("affiche montant affecté, restant et pourcentage", () => {
    expect(goalProgress(1000000, 250000)).toEqual({ saved: 250000, remaining: 750000, percent: 25, reached: false });
    expect(goalProgress(100000, 120000)).toMatchObject({ remaining: 0, percent: 100, reached: true });
  });
});

describe("budgets", () => {
  it("consommé, restant, seuil et dépassement", () => {
    expect(budgetStatus({ amount: 50000, consumed: 30000, alertPercent: 80 })).toMatchObject({ remaining: 20000, percent: 60, level: "OK" });
    expect(budgetStatus({ amount: 50000, consumed: 40000, alertPercent: 80 })).toMatchObject({ percent: 80, level: "SEUIL" });
    expect(budgetStatus({ amount: 50000, consumed: 62000, alertPercent: 80 })).toMatchObject({ remaining: -12000, overrun: 12000, level: "DEPASSE" });
  });

  it("le report du mois précédent augmente le disponible", () => {
    expect(budgetStatus({ amount: 50000, consumed: 60000, alertPercent: 80, carried: 15000 })).toMatchObject({ available: 65000, remaining: 5000, level: "SEUIL" });
  });
});
