import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { formatFCFA } from "@/lib/money";
import { formatDateFr } from "@/lib/periods";
import { firstParam, type SearchParams } from "@/lib/period-params";
import { listOrders, receivables } from "@/lib/orders/service";
import { ACTIVITIES, ACTIVITY_LABELS, ORDER_STATUS_LABELS, type Activity, type OrderStatus } from "@/lib/orders/calc";
import { AlertBadge, OrderStatusBadge, PaymentBadge, ProgressBar } from "@/components/badges";
import { OrdersFilter } from "./filter";

export default async function OrdersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { userId } = await requireUser();
  const sp = await searchParams;
  const statut = firstParam(sp.statut) ?? "OUVERTES";
  const activite = firstParam(sp.activite);
  const status = statut === "TOUTES" ? undefined : (statut as OrderStatus | "OUVERTES");
  const activity = activite && (ACTIVITIES as string[]).includes(activite) ? (activite as Activity) : undefined;
  const clientId = firstParam(sp.client) || undefined;

  const [orders, all, clients] = await Promise.all([
    listOrders(prisma, userId, { status, activity, clientId }),
    listOrders(prisma, userId),
    prisma.client.findMany({ where: { userId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const r = receivables(all);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Commandes</h1>
          <p className="text-sm text-muted">
            {r.openOrders} en cours · créances {formatFCFA(r.total)}
            {r.overdueCount > 0 && <span className="text-neg"> · {r.overdueCount} paiement(s) en retard</span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/commandes/nouvelle" className="btn-primary">+ Prestation</Link>
          <Link href="/commandes/nouvelle?type=vente" className="btn-secondary">+ Vente</Link>
          <Link href="/commandes/nouvelle?type=commission" className="btn-secondary">+ Commission</Link>
        </div>
      </div>

      <div className="card">
        <OrdersFilter
          statut={statut}
          activite={activity ?? ""}
          client={clientId ?? ""}
          clients={clients}
          statuses={Object.entries(ORDER_STATUS_LABELS).map(([value, label]) => ({ value, label }))}
          activities={ACTIVITIES.map((a) => ({ value: a, label: ACTIVITY_LABELS[a] }))}
        />
      </div>

      {orders.length === 0 ? (
        <p className="card text-center text-sm text-muted">Aucune commande pour ces filtres.</p>
      ) : (
        <ul className="card divide-y divide-line p-0 sm:p-0" data-testid="orders-list">
          {orders.map((o) => (
            <li key={o.id}>
              <Link href={`/commandes/${o.id}`} className="grid gap-2 px-4 py-3 hover:bg-surface sm:grid-cols-[1fr_10rem_9rem] sm:items-center">
                <div className="min-w-0">
                  <p className="truncate font-medium">{o.title}</p>
                  <p className="truncate text-xs text-muted">
                    {o.client.name} · {ACTIVITY_LABELS[o.activity]} · {formatDateFr(o.orderDateIso)}
                    {o.dueIso && ` · livraison ${formatDateFr(o.dueIso)}`}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <OrderStatusBadge status={o.status} />
                    <PaymentBadge status={o.money.status} />
                    {o.deliveryLate && <AlertBadge>Livraison en retard</AlertBadge>}
                    {o.lateSteps > 0 && <AlertBadge>{o.lateSteps} étape(s) en retard</AlertBadge>}
                    {o.paymentLate && <AlertBadge>Paiement en retard</AlertBadge>}
                    {o.charges.overBudget && <AlertBadge>Budget dépassé</AlertBadge>}
                  </div>
                </div>
                <div>{o.steps.length > 0 && <ProgressBar value={o.progress} />}</div>
                <div className="text-right">
                  <p className="tabular font-semibold">{formatFCFA(o.agreedPrice)}</p>
                  <p className="tabular text-xs text-muted">encaissé {formatFCFA(o.money.paid)}</p>
                  {o.money.remaining > 0 && <p className="tabular text-xs text-warn">reste {formatFCFA(o.money.remaining)}</p>}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
