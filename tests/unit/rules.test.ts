import { describe, expect, it } from "vitest";
import { formatFCFA, parseAmount, percentChange } from "@/lib/money";
import { buildPeriod, isIsoDate, previousPeriod, todayIso } from "@/lib/periods";
import { base32Decode, base32Encode, hotp, totpCode, verifyTotp } from "@/lib/totp";
import { summarize, totalsByGroup, walletBalance, type TxLike } from "@/lib/wallet/calc";

describe("montants FCFA", () => {
  it("formate avec séparateurs de milliers et sans décimales", () => {
    expect(formatFCFA(1250000)).toBe("1 250 000 FCFA");
    expect(formatFCFA(0)).toBe("0 FCFA");
    expect(formatFCFA(-5000)).toBe("−5 000 FCFA");
  });

  it("lit les saisies courantes", () => {
    expect(parseAmount("100000")).toBe(100000);
    expect(parseAmount("1 250 000")).toBe(1250000);
    expect(parseAmount("1.250.000")).toBe(1250000);
    expect(parseAmount(" 25000 FCFA")).toBe(25000);
  });

  it("refuse décimales, négatifs, zéro, texte et montants démesurés", () => {
    for (const bad of ["", "0", "-500", "12,5", "12.50abc", "abc", "1000000001", "1e6"]) {
      expect(parseAmount(bad), bad).toBeNull();
    }
  });

  it("calcule une variation en pourcentage", () => {
    expect(percentChange(150, 100)).toBe(50);
    expect(percentChange(50, 100)).toBe(-50);
    expect(percentChange(10, 0)).toBeNull();
  });
});

describe("périodes", () => {
  it("valide les dates", () => {
    expect(isIsoDate("2026-02-28")).toBe(true);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("07/12/2026")).toBe(false);
  });

  it("donne la date du jour au Cameroun (UTC+1)", () => {
    expect(todayIso(new Date("2026-12-31T23:30:00Z"))).toBe("2027-01-01");
  });

  it("construit mois, trimestre et année", () => {
    expect(buildPeriod("mois", "2026-02-14")).toMatchObject({ from: "2026-02-01", to: "2026-02-28" });
    expect(buildPeriod("mois", "2024-02-14")).toMatchObject({ from: "2024-02-01", to: "2024-02-29" });
    expect(buildPeriod("trimestre", "2026-11-03")).toMatchObject({ from: "2026-10-01", to: "2026-12-31" });
    expect(buildPeriod("annee", "2026-06-01")).toMatchObject({ from: "2026-01-01", to: "2026-12-31" });
  });

  it("calcule la période précédente comparable", () => {
    expect(previousPeriod(buildPeriod("mois", "2026-01-10"))).toMatchObject({ from: "2025-12-01", to: "2025-12-31" });
    expect(previousPeriod(buildPeriod("trimestre", "2026-02-10"))).toMatchObject({ from: "2025-10-01", to: "2025-12-31" });
    const custom = buildPeriod("perso", "2026-12-07", "2026-12-01", "2026-12-10");
    expect(previousPeriod(custom)).toMatchObject({ from: "2026-11-21", to: "2026-11-30" });
  });

  it("remet dans l'ordre une période personnalisée inversée", () => {
    expect(buildPeriod("perso", "2026-12-07", "2026-12-10", "2026-12-01")).toMatchObject({ from: "2026-12-01", to: "2026-12-10" });
  });
});

describe("TOTP (RFC 6238)", () => {
  // Secret de référence de la RFC : « 12345678901234567890 ».
  const rfcSecret = base32Encode(Buffer.from("12345678901234567890"));

  it("encode et décode le base32", () => {
    expect(base32Decode(rfcSecret).toString()).toBe("12345678901234567890");
  });

  it("retrouve les valeurs de test officielles", () => {
    expect(hotp(Buffer.from("12345678901234567890"), 0)).toBe("755224");
    expect(totpCode(rfcSecret, 59_000)).toBe("287082");
    expect(totpCode(rfcSecret, 1_111_111_109_000)).toBe("081804");
    expect(totpCode(rfcSecret, 2_000_000_000_000)).toBe("279037");
  });

  it("accepte ±30 s de décalage et refuse au-delà", () => {
    const now = 1_700_000_000_000;
    const code = totpCode(rfcSecret, now);
    expect(verifyTotp(rfcSecret, code, 0, now + 30_000)).not.toBeNull();
    expect(verifyTotp(rfcSecret, code, 0, now - 30_000)).not.toBeNull();
    expect(verifyTotp(rfcSecret, code, 0, now + 90_000)).toBeNull();
  });

  it("refuse la réutilisation d'un code déjà accepté", () => {
    const now = 1_700_000_000_000;
    const code = totpCode(rfcSecret, now);
    const step = verifyTotp(rfcSecret, code, 0, now);
    expect(step).not.toBeNull();
    expect(verifyTotp(rfcSecret, code, step!, now)).toBeNull();
  });

  it("refuse un format invalide", () => {
    expect(verifyTotp(rfcSecret, "12345", 0)).toBeNull();
    expect(verifyTotp(rfcSecret, "abcdef", 0)).toBeNull();
  });
});

describe("calculs du Wallet", () => {
  const tx = (direction: "IN" | "OUT", amount: number, group: TxLike["group"], kind: TxLike["kind"] = "NORMAL"): TxLike => ({
    direction,
    amount,
    group,
    kind,
  });

  it("solde = ouverture + entrées − sorties", () => {
    expect(
      walletBalance([tx("IN", 200000, "OUVERTURE", "OPENING"), tx("IN", 100000, "SALAIRE"), tx("OUT", 50000, "DEPENSE_PRO")]),
    ).toBe(250000);
  });

  it("une opération annulée ne compte plus, ni dans le solde ni dans son groupe", () => {
    const txs = [tx("OUT", 50000, "DEPENSE_PRO"), tx("IN", 50000, "DEPENSE_PRO", "REVERSAL")];
    expect(walletBalance(txs)).toBe(0);
    expect(totalsByGroup(txs).DEPENSE_PRO).toBe(0);
  });

  it("le solde d'ouverture n'est jamais un revenu ; le salaire n'est pas un revenu du business", () => {
    const s = summarize([
      tx("IN", 300000, "OUVERTURE", "OPENING"),
      tx("IN", 100000, "SALAIRE"),
      tx("IN", 80000, "REVENU_PRO"),
      tx("OUT", 30000, "DEPENSE_PRO"),
      tx("OUT", 20000, "RETRAIT_PERSO"),
    ]);
    expect(s.totals.OUVERTURE).toBe(300000);
    expect(s.totalIn).toBe(180000);
    expect(s.totalOut).toBe(50000);
    expect(s.netCashFlow).toBe(130000);
    expect(s.businessResult).toBe(50000); // 80 000 − 30 000 : ni salaire ni retraits
  });
});
