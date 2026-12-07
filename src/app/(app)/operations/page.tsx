import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { formatFCFA } from "@/lib/money";
import { formatDateFr } from "@/lib/periods";
import { firstParam, periodFromParams, type SearchParams } from "@/lib/period-params";
import { fromDbDate, listTransactions } from "@/lib/wallet/service";
import { PeriodFilter } from "@/components/period-filter";
import { OperationsFilter } from "./filter";

const KIND_BADGE = {
  OPENING: { text: "Ouverture", cls: "bg-blue-50 text-brand" },
  REVERSAL: { text: "Annulation", cls: "bg-amber-50 text-warn" },
  NORMAL: null,
} as const;

export default async function OperationsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { userId } = await requireUser();
  const sp = await searchParams;
  const { period, refDate } = periodFromParams(sp);
  const sens = firstParam(sp.sens);
  const direction = sens === "entrees" ? "IN" : sens === "sorties" ? "OUT" : undefined;
  const categoryId = firstParam(sp.categorie) || undefined;
  const added = firstParam(sp.ajout);

  const [txs, categories] = await Promise.all([
    listTransactions(prisma, userId, { from: period.from, to: period.to, direction, categoryId }),
    prisma.category.findMany({ where: { userId }, orderBy: [{ direction: "asc" }, { name: "asc" }] }),
  ]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Opérations</h1>
          <p className="text-sm text-muted first-letter:uppercase">{period.label} · {txs.length} opération(s)</p>
        </div>
        <div className="flex gap-2">
          <Link href="/operations/nouvelle?type=entree" className="btn-primary">+ Entrée</Link>
          <Link href="/operations/nouvelle?type=sortie" className="btn-secondary">− Sortie</Link>
        </div>
      </div>

      {added && (
        <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-pos">
          {added === "entree" ? "Entrée" : "Sortie"} enregistrée. Le solde du Wallet a été mis à jour.
        </p>
      )}

      <div className="card flex flex-wrap items-end gap-3">
        <PeriodFilter kind={period.kind} from={period.from} to={period.to} refDate={refDate} />
        <OperationsFilter
          sens={sens ?? ""}
          categorie={categoryId ?? ""}
          categories={categories.map((c) => ({ id: c.id, name: c.name, direction: c.direction }))}
        />
      </div>

      {txs.length === 0 ? (
        <p className="card text-center text-sm text-muted">Aucune opération sur cette période.</p>
      ) : (
        <ul className="card divide-y divide-line p-0 sm:p-0" data-testid="operations-list">
          {txs.map((t) => {
            const badge = KIND_BADGE[t.kind];
            const cancelled = Boolean(t.reversedBy);
            return (
              <li key={t.id}>
                <Link href={`/operations/${t.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface">
                  <div className="min-w-0">
                    <p className={`truncate font-medium ${cancelled ? "text-muted line-through" : ""}`}>
                      {t.category.name}
                      {badge && <span className={`ml-2 rounded px-1.5 py-0.5 text-xs no-underline ${badge.cls}`}>{badge.text}</span>}
                      {cancelled && <span className="ml-2 rounded bg-surface px-1.5 py-0.5 text-xs">Annulée</span>}
                    </p>
                    <p className="truncate text-xs text-muted">
                      {formatDateFr(fromDbDate(t.date))}
                      {t.description && ` · ${t.description}`}
                      {(t.order || t.orderCharge) && ` · commande « ${(t.order ?? t.orderCharge!.order).title} »`}
                    </p>
                  </div>
                  <span className={`tabular shrink-0 font-semibold ${t.direction === "IN" ? "text-pos" : "text-neg"}`}>
                    {t.direction === "IN" ? "+" : "−"}
                    {formatFCFA(t.amount)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
