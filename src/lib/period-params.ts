import { buildPeriod, isIsoDate, parsePeriodKind, todayIso, type Period } from "./periods";

export type SearchParams = Record<string, string | string[] | undefined>;

function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

/** Lit la période demandée dans l'URL (?periode=mois&ref=2026-12-01, ou ?periode=perso&du=…&au=…). */
export function periodFromParams(sp: SearchParams): { period: Period; refDate: string } {
  const kind = parsePeriodKind(one(sp.periode));
  const ref = one(sp.ref);
  const refDate = isIsoDate(ref) ? ref : todayIso();
  return { period: buildPeriod(kind, refDate, one(sp.du), one(sp.au)), refDate };
}

export { one as firstParam };
