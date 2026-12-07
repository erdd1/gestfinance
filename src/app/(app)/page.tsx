import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { formatFCFA, percentChange } from "@/lib/money";
import { formatDateFr, previousPeriod } from "@/lib/periods";
import { periodFromParams, type SearchParams } from "@/lib/period-params";
import { getBalance, getOpening, getPeriodSummary } from "@/lib/wallet/service";
import { GROUP_LABELS, type Group } from "@/lib/wallet/calc";
import { PeriodFilter } from "@/components/period-filter";
import { activityBreakdown, listOrders, receivables } from "@/lib/orders/service";
import { ACTIVITY_LABELS } from "@/lib/orders/calc";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { userId } = await requireUser();
  const { period, refDate } = periodFromParams(await searchParams);
  const prev = previousPeriod(period);

  const [balance, opening, current, previous, orders, activities] = await Promise.all([
    getBalance(prisma, userId),
    getOpening(prisma, userId),
    getPeriodSummary(prisma, userId, period.from, period.to),
    getPeriodSummary(prisma, userId, prev.from, prev.to),
    listOrders(prisma, userId),
    activityBreakdown(prisma, userId, period.from, period.to),
  ]);
  const r = receivables(orders);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Tableau de bord</h1>
          <p className="text-sm text-muted first-letter:uppercase">{period.label}</p>
        </div>
        <PeriodFilter kind={period.kind} from={period.from} to={period.to} refDate={refDate} />
      </div>

      <section className="grid gap-3 sm:grid-cols-3" aria-label="Synthèse">
        <div className="card bg-ink text-white sm:col-span-1" data-testid="wallet-balance">
          <p className="text-sm text-white/70">Solde Wallet actuel</p>
          <p className="tabular mt-1 text-3xl font-bold">{formatFCFA(balance)}</p>
          <p className="mt-2 text-xs text-white/60">Tout l&apos;historique, solde d&apos;ouverture compris.</p>
        </div>
        <div className="card">
          <p className="text-sm text-muted">Solde d&apos;ouverture</p>
          <p className="tabular mt-1 text-2xl font-semibold" data-testid="opening-balance">{formatFCFA(opening?.amount ?? 0)}</p>
          <p className="mt-2 text-xs text-muted">au {opening ? formatDateFr(opening.date) : "—"} · n&apos;est pas un revenu</p>
        </div>
        <div className="card">
          <p className="text-sm text-muted">Résultat estimé du business</p>
          <p className={`tabular mt-1 text-2xl font-semibold ${current.businessResult < 0 ? "text-neg" : "text-pos"}`} data-testid="business-result">
            {formatFCFA(current.businessResult)}
          </p>
          <Delta current={current.businessResult} previous={previous.businessResult} />
          <p className="mt-1 text-xs text-muted">Revenus du business − dépenses pro, vision trésorerie, avant impôts.</p>
        </div>
      </section>

      <div className="flex flex-wrap gap-2">
        <Link href="/operations/nouvelle?type=entree" className="btn-primary flex-1 sm:flex-none">+ Entrée</Link>
        <Link href="/operations/nouvelle?type=sortie" className="btn-secondary flex-1 sm:flex-none">− Sortie</Link>
        <Link href="/commandes/nouvelle" className="btn-secondary flex-1 sm:flex-none">+ Commande</Link>
      </div>

      <section className="grid gap-3 sm:grid-cols-3" aria-label="Clients et commandes">
        <Link href="/commandes?statut=TOUTES" className="card hover:border-brand" data-testid="receivables">
          <p className="text-sm text-muted">Créances clients (reste à recevoir)</p>
          <p className="tabular mt-1 text-2xl font-semibold text-warn">{formatFCFA(r.total)}</p>
          <p className={`mt-1 text-xs ${r.overdueCount ? "text-neg" : "text-muted"}`}>
            {r.overdueCount ? `dont ${formatFCFA(r.overdueTotal)} en retard (${r.overdueCount} commande(s))` : "aucun paiement en retard"}
          </p>
        </Link>
        <Link href="/commandes" className="card hover:border-brand" data-testid="open-orders">
          <p className="text-sm text-muted">Commandes en cours</p>
          <p className="tabular mt-1 text-2xl font-semibold">{r.openOrders}</p>
          <p className={`mt-1 text-xs ${r.lateDeliveries || r.lateSteps ? "text-neg" : "text-muted"}`}>
            {r.lateDeliveries || r.lateSteps
              ? `${r.lateDeliveries} livraison(s) et ${r.lateSteps} étape(s) en retard`
              : "aucun retard"}
          </p>
        </Link>
        <div className="card" data-testid="over-budget">
          <p className="text-sm text-muted">Budgets de commande dépassés</p>
          <p className={`tabular mt-1 text-2xl font-semibold ${r.overBudgetOrders ? "text-neg" : ""}`}>{r.overBudgetOrders}</p>
          <p className="mt-1 text-xs text-muted">charges réelles supérieures au prévu</p>
        </div>
      </section>

      <section className="grid gap-3 md:grid-cols-2">
        <Breakdown
          title="Entrées de la période"
          groups={["REVENU_PRO", "SALAIRE", "AUTRE_REVENU"]}
          current={current.totals}
          previous={previous.totals}
          total={current.totalIn}
          previousTotal={previous.totalIn}
          testId="in-breakdown"
        />
        <Breakdown
          title="Sorties de la période"
          groups={["DEPENSE_PRO", "RETRAIT_PERSO", "AUTRE_SORTIE"]}
          current={current.totals}
          previous={previous.totals}
          total={current.totalOut}
          previousTotal={previous.totalOut}
          invert
          testId="out-breakdown"
        />
      </section>

      <section className="card flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm text-muted">Flux net de la période (entrées − sorties)</p>
          <p className={`tabular text-xl font-semibold ${current.netCashFlow < 0 ? "text-neg" : "text-pos"}`} data-testid="net-flow">
            {formatFCFA(current.netCashFlow)}
          </p>
        </div>
        <p className="text-xs text-muted">Comparaison : {prev.label}</p>
      </section>

      <section className="card" data-testid="activity-breakdown">
        <h2 className="mb-1 font-semibold">Par activité</h2>
        <p className="mb-3 text-xs text-muted">Vision trésorerie sur la période : revenus encaissés − charges directes payées des commandes.</p>
        {activities.length === 0 ? (
          <p className="text-sm text-muted">Aucun revenu du business sur la période.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="py-1 font-medium">Activité</th>
                <th className="py-1 text-right font-medium">Revenus</th>
                <th className="py-1 text-right font-medium">Charges directes</th>
                <th className="py-1 text-right font-medium">Marge</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {activities.map((a) => (
                <tr key={a.activity ?? "none"}>
                  <td className="py-2">{a.activity ? ACTIVITY_LABELS[a.activity] : "Non rattaché à une commande"}</td>
                  <td className="tabular py-2 text-right">{formatFCFA(a.revenue)}</td>
                  <td className="tabular py-2 text-right">{formatFCFA(a.directCosts)}</td>
                  <td className={`tabular py-2 text-right font-medium ${a.margin < 0 ? "text-neg" : "text-pos"}`}>{formatFCFA(a.margin)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <p className="text-xs text-muted">Enveloppes, objectifs et alertes apparaîtront ici avec les lots 3 et 4.</p>
    </div>
  );
}

function Delta({ current, previous, invert = false }: { current: number; previous: number; invert?: boolean }) {
  const pct = percentChange(current, previous);
  const diff = current - previous;
  if (diff === 0) return <p className="mt-1 text-xs text-muted">= période précédente</p>;
  const good = invert ? diff < 0 : diff > 0;
  return (
    <p className={`mt-1 text-xs ${good ? "text-pos" : "text-neg"}`}>
      {diff > 0 ? "▲" : "▼"} {formatFCFA(Math.abs(diff))}
      {pct !== null && ` (${pct > 0 ? "+" : ""}${pct} %)`} vs période précédente
    </p>
  );
}

function Breakdown({
  title,
  groups,
  current,
  previous,
  total,
  previousTotal,
  invert = false,
  testId,
}: {
  title: string;
  groups: Group[];
  current: Record<Group, number>;
  previous: Record<Group, number>;
  total: number;
  previousTotal: number;
  invert?: boolean;
  testId: string;
}) {
  return (
    <div className="card" data-testid={testId}>
      <h2 className="mb-3 font-semibold">{title}</h2>
      <dl className="divide-y divide-line">
        {groups.map((g) => (
          <div key={g} className="flex items-start justify-between gap-3 py-2">
            <dt className="text-sm">{GROUP_LABELS[g]}</dt>
            <dd className="text-right">
              <span className="tabular font-medium">{formatFCFA(current[g])}</span>
              <Delta current={current[g]} previous={previous[g]} invert={invert} />
            </dd>
          </div>
        ))}
        <div className="flex items-start justify-between gap-3 pt-3">
          <dt className="font-semibold">Total</dt>
          <dd className="text-right">
            <span className="tabular font-bold">{formatFCFA(total)}</span>
            <Delta current={total} previous={previousTotal} invert={invert} />
          </dd>
        </div>
      </dl>
    </div>
  );
}
