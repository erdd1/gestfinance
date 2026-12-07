/**
 * Périodes de filtrage. Toutes les dates sont des jours calendaires « AAAA-MM-JJ »,
 * manipulés en UTC pour éviter tout décalage de fuseau.
 */

export const TIME_ZONE = "Africa/Douala";

export type PeriodKind = "mois" | "trimestre" | "annee" | "perso";

export type Period = {
  kind: PeriodKind;
  /** Premier jour inclus. */
  from: string;
  /** Dernier jour inclus. */
  to: string;
  label: string;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Date du jour au Cameroun. */
export function todayIso(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function toDate(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`);
}

function toIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return toIso(d);
}

function lastDayOfMonth(year: number, monthIndex: number): string {
  return toIso(new Date(Date.UTC(year, monthIndex + 1, 0)));
}

function firstDay(year: number, monthIndex: number): string {
  return toIso(new Date(Date.UTC(year, monthIndex, 1)));
}

const MONTHS = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
];

export function formatDateFr(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** Construit la période contenant la date de référence. */
export function buildPeriod(kind: PeriodKind, ref: string, customFrom?: string, customTo?: string): Period {
  const d = toDate(ref);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  switch (kind) {
    case "mois":
      return { kind, from: firstDay(y, m), to: lastDayOfMonth(y, m), label: `${MONTHS[m]} ${y}` };
    case "trimestre": {
      const q = Math.floor(m / 3);
      return {
        kind,
        from: firstDay(y, q * 3),
        to: lastDayOfMonth(y, q * 3 + 2),
        label: `${q + 1}${q === 0 ? "er" : "e"} trimestre ${y}`,
      };
    }
    case "annee":
      return { kind, from: firstDay(y, 0), to: lastDayOfMonth(y, 11), label: `année ${y}` };
    case "perso": {
      let from = isIsoDate(customFrom) ? customFrom : firstDay(y, m);
      let to = isIsoDate(customTo) ? customTo : ref;
      if (from > to) [from, to] = [to, from];
      return { kind, from, to, label: `du ${formatDateFr(from)} au ${formatDateFr(to)}` };
    }
  }
}

/** Période précédente comparable : mois, trimestre ou année précédents ; même durée pour une période libre. */
export function previousPeriod(p: Period): Period {
  if (p.kind === "perso") {
    const days = Math.round((toDate(p.to).getTime() - toDate(p.from).getTime()) / 86_400_000) + 1;
    const to = addDays(p.from, -1);
    const from = addDays(to, -(days - 1));
    return { kind: "perso", from, to, label: `du ${formatDateFr(from)} au ${formatDateFr(to)}` };
  }
  return buildPeriod(p.kind, addDays(p.from, -1));
}

export function parsePeriodKind(value: unknown): PeriodKind {
  return value === "trimestre" || value === "annee" || value === "perso" ? value : "mois";
}
