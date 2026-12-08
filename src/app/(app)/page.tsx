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
import { budgetReport, getAllocationOverview, listGoals, pendingReceipts } from "@/lib/envelopes/service";
import { ProgressBar } from "@/components/badges";
import { HEALTH_DISCLAIMER, HEALTH_LABELS, getHealth } from "@/lib/pilotage/health";
import { listFollowUps } from "@/lib/pilotage/followups";
import { todayIso } from "@/lib/periods";

export default async function DashboardPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { userId } = await requireUser();
  const { period, refDate } = periodFromParams(await searchParams);
  const prev = previousPeriod(period);

  const [overview, pending, goals, budgets] = await Promise.all([
    getAllocationOverview(prisma, userId),
    pendingReceipts(prisma, userId),
    listGoals(prisma, userId),
    budgetReport(prisma, userId),
  ]);
  const budgetAlerts = budgets.filter((b) => b.level !== "OK");
  const today = todayIso();
  const [health, followUps, alerts] = await Promise.all([
    getHealth(prisma, userId, today),
    listFollowUps(prisma, userId, {}, today),
    prisma.notification.findMany({ where: { userId, readAt: null }, orderBy: { createdAt: "desc" }, take: 5 }),
  ]);
  const dueFollowUps = followUps.filter((f) => f.bucket === "EN_RETARD" || f.bucket === "AUJOURDHUI");
  const nextFollowUps = followUps.filter((f) => f.bucket === "A_VENIR").slice(0, 3);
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
          <p className="mt-2 text-xs text-white/60">Tout votre argent enregistré : espèces, Mobile Money, banque.</p>
        </div>
        <div className="card">
          <p className="text-sm text-muted">Solde d&apos;ouverture</p>
          <p className="tabular mt-1 text-2xl font-semibold" data-testid="opening-balance">{formatFCFA(opening?.amount ?? 0)}</p>
          <p className="mt-2 text-xs text-muted">au {opening ? formatDateFr(opening.date) : "—"} · n&apos;est pas un revenu</p>
        </div>
        <div className="card">
          <p className="text-sm text-muted">Bénéfice du business</p>
          <p className={`tabular mt-1 text-2xl font-semibold ${current.businessResult < 0 ? "text-neg" : "text-pos"}`} data-testid="business-result">
            {formatFCFA(current.businessResult)}
          </p>
          <Delta current={current.businessResult} previous={previous.businessResult} />
          <p className="mt-1 text-xs text-muted">Bénéfice du business une fois soustraites les charges de chaque projet et les autres dépenses professionnelles. Sans le salaire ni les dépenses perso. Avant impôts.</p>
        </div>
      </section>

      <section className="grid gap-3 md:grid-cols-[1fr_1fr]">
        <details className={`card ${health.level === "FRAGILE" ? "border-red-300 bg-red-50/60" : health.level === "A_SURVEILLER" ? "border-amber-300 bg-amber-50/60" : "border-emerald-200 bg-emerald-50/50"}`} data-testid="health">
          <summary className="cursor-pointer list-none">
            <p className="text-sm text-muted">Santé financière</p>
            <p className={`text-2xl font-bold ${health.level === "FRAGILE" ? "text-neg" : health.level === "A_SURVEILLER" ? "text-warn" : "text-pos"}`}>{HEALTH_LABELS[health.level]}</p>
            <p className="text-xs text-brand underline">Voir le détail du calcul</p>
          </summary>
          <ul className="mt-3 space-y-1.5 text-sm">
            {health.checks.map((c) => (
              <li key={c.label}>
                <span aria-hidden>{c.level === "OK" ? "🟢" : c.level === "ATTENTION" ? "🟠" : "🔴"}</span> <strong>{c.label}</strong> — {c.detail}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted">Stable : aucun point rouge et au plus un orange. Fragile : deux points rouges ou plus. {HEALTH_DISCLAIMER}</p>
        </details>
        <div className="card" data-testid="dashboard-alerts">
          <div className="mb-1 flex items-center justify-between">
            <h2 className="font-semibold">Alertes et relances</h2>
            <Link href="/notifications" className="text-xs text-brand underline">Toutes</Link>
          </div>
          {alerts.length === 0 && dueFollowUps.length === 0 ? (
            <p className="text-sm text-pos">Rien d&apos;urgent.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {dueFollowUps.length > 0 && (
                <li><Link href="/relances" className="font-medium text-warn underline">{dueFollowUps.length} relance(s) client à faire</Link></li>
              )}
              {alerts.map((a) => (
                <li key={a.id}><Link href={a.link} className="hover:underline"><strong>{a.title}</strong> — <span className="text-muted">{a.body}</span></Link></li>
              ))}
            </ul>
          )}
          {nextFollowUps.length > 0 && (
            <p className="mt-2 text-xs text-muted">Prochaines relances : {nextFollowUps.map((f) => `${f.client.name} (${new Date(`${f.dueIso}T00:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" })})`).join(", ")}</p>
          )}
        </div>
      </section>

      {overview.envelopes.length > 0 && (
        <section className="grid gap-3 sm:grid-cols-3" aria-label="Affectation" data-testid="dashboard-allocation">
          <Link href="/caisses" className="card hover:border-brand">
            <p className="text-sm text-muted">Mis dans les caisses</p>
            <p className="tabular mt-1 text-2xl font-semibold">{formatFCFA(overview.allocated)}</p>
            <p className="mt-1 text-xs text-muted">déjà prévu pour un usage précis ; fait partie du Wallet</p>
          </Link>
          <Link href="/caisses" className="card hover:border-brand">
            <p className="text-sm text-muted">Argent non réservé</p>
            <p className={`tabular mt-1 text-2xl font-semibold ${overview.free < 0 ? "text-neg" : "text-pos"}`}>{formatFCFA(overview.free)}</p>
            <p className="mt-1 text-xs text-muted">utilisable sans toucher à l&apos;argent mis de côté (Wallet − caisses)</p>
          </Link>
          <Link href="/repartition" className={`card hover:border-brand ${pending.length ? "border-amber-300 bg-amber-50" : ""}`}>
            <p className="text-sm text-muted">Encaissements à répartir</p>
            <p className="tabular mt-1 text-2xl font-semibold">{pending.length}</p>
            <p className="mt-1 text-xs text-muted">{pending.length ? `${formatFCFA(pending.reduce((s, t) => s + t.amount, 0))} en attente de répartition` : "tout est réparti"}</p>
          </Link>
        </section>
      )}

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

      {(goals.length > 0 || budgets.length > 0) && (
        <section className="grid gap-3 md:grid-cols-2">
          {goals.length > 0 && (
            <Link href="/objectifs" className="card hover:border-brand" data-testid="dashboard-goals">
              <h2 className="mb-2 font-semibold">Épargne et objectifs</h2>
              <ul className="space-y-2">
                {goals.slice(0, 4).map((g) => (
                  <li key={g.id} className="text-sm">
                    <div className="flex justify-between gap-2"><span>{g.name}</span><span className="tabular text-muted">{formatFCFA(g.saved)} / {formatFCFA(g.target)}</span></div>
                    <ProgressBar value={g.percent} />
                  </li>
                ))}
              </ul>
            </Link>
          )}
          {budgets.length > 0 && (
            <Link href="/budgets" className="card hover:border-brand" data-testid="dashboard-budgets">
              <h2 className="mb-2 font-semibold">Budgets du mois</h2>
              {budgetAlerts.length === 0 ? (
                <p className="text-sm text-pos">Tous les budgets sont sous leur seuil d&apos;alerte.</p>
              ) : (
                <ul className="space-y-1 text-sm">
                  {budgetAlerts.map((b) => (
                    <li key={b.id} className={b.level === "DEPASSE" ? "text-neg" : "text-warn"}>
                      {b.name} : {b.level === "DEPASSE" ? `dépassé de ${formatFCFA(b.overrun)}` : `${b.percent} % consommé`}
                    </li>
                  ))}
                </ul>
              )}
            </Link>
          )}
        </section>
      )}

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

      <p className="text-xs text-muted"><Link href="/bilans" className="underline">Bilans mensuels</Link> · <Link href="/retours" className="underline">Retours clients</Link></p>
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
