import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { formatFCFA } from "@/lib/money";
import { firstParam, type SearchParams } from "@/lib/period-params";
import { clientTotals, listOrders, searchClients } from "@/lib/orders/service";
import { AlertBadge, Badge } from "@/components/badges";

const STATUS = { PROSPECT: "Prospect", CLIENT: "Client", INACTIF: "Inactif" } as const;

export default async function ClientsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { userId } = await requireUser();
  const sp = await searchParams;
  const q = firstParam(sp.q) ?? "";
  const archived = firstParam(sp.archives) === "1";
  const [clients, orders] = await Promise.all([searchClients(prisma, userId, q, archived), listOrders(prisma, userId)]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Clients</h1>
          <p className="text-sm text-muted">{clients.length} fiche(s)</p>
        </div>
        <Link href="/clients/nouveau" className="btn-primary">+ Nouveau client</Link>
      </div>

      <form method="get" className="card flex flex-wrap items-end gap-2" role="search">
        <div className="min-w-48 flex-1">
          <label className="label" htmlFor="q">Rechercher par nom ou téléphone</label>
          <input id="q" name="q" type="search" defaultValue={q} className="field" placeholder="ex. Awa ou 699 12" />
        </div>
        <label className="flex items-center gap-2 pb-3 text-sm">
          <input type="checkbox" name="archives" value="1" defaultChecked={archived} /> Inclure les archivés
        </label>
        <button type="submit" className="btn-secondary">Rechercher</button>
      </form>

      {clients.length === 0 ? (
        <p className="card text-center text-sm text-muted">Aucun client{q && " pour cette recherche"}.</p>
      ) : (
        <ul className="card divide-y divide-line p-0 sm:p-0" data-testid="clients-list">
          {clients.map((c) => {
            const totals = clientTotals(orders.filter((o) => o.clientId === c.id));
            return (
              <li key={c.id}>
                <Link href={`/clients/${c.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface">
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {c.name} <Badge className="bg-surface text-muted">{STATUS[c.status]}</Badge>
                      {c.archived && <Badge className="ml-1 bg-surface text-muted">Archivé</Badge>}
                    </p>
                    <p className="truncate text-xs text-muted">{[c.phone, c.whatsapp && `WhatsApp ${c.whatsapp}`, c.email].filter(Boolean).join(" · ") || "—"}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    {totals.remaining > 0 ? (
                      <p className="tabular text-sm font-semibold text-warn">Doit {formatFCFA(totals.remaining)}</p>
                    ) : (
                      <p className="text-xs text-muted">Rien à recevoir</p>
                    )}
                    {totals.overdue > 0 && <AlertBadge>Paiement en retard</AlertBadge>}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
