import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { formatFCFA } from "@/lib/money";
import { formatDateFr, todayIso } from "@/lib/periods";
import { firstParam, type SearchParams } from "@/lib/period-params";
import { fromDbDate } from "@/lib/wallet/service";
import { getAllocationOverview, listAllocations, listGoals, pendingReceipts } from "@/lib/envelopes/service";
import { DEFAULT_ENVELOPES } from "@/lib/envelopes/calc";
import { setupEnvelopesAction } from "@/app/actions/envelopes";
import { Badge } from "@/components/badges";
import { CancelAllocationButton, CreateEnvelopeForm, MoveForm } from "./forms";

export default async function EnvelopesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { userId } = await requireUser();
  const sp = await searchParams;
  const overview = await getAllocationOverview(prisma, userId);

  if (overview.envelopes.length === 0) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <h1 className="text-xl font-bold">Enveloppes</h1>
        <div className="card space-y-3">
          <p>
            Les enveloppes indiquent <strong>à quoi est destiné</strong> l&apos;argent de votre Wallet. Ce ne sont pas des
            comptes en plus : le Wallet reste unique, les enveloppes en sont une répartition interne.
          </p>
          <p className="text-sm text-muted">Enveloppes proposées (vous pourrez les renommer, en ajouter ou en désactiver) :</p>
          <ul className="space-y-2 text-sm">
            {DEFAULT_ENVELOPES.map((e) => (
              <li key={e.kind}><strong>{e.name}</strong> — {e.description}</li>
            ))}
          </ul>
          <form action={setupEnvelopesAction}>
            <button type="submit" className="btn-primary">Mettre en place ces enveloppes</button>
          </form>
        </div>
      </div>
    );
  }

  const [pending, allocations, goals] = await Promise.all([pendingReceipts(prisma, userId), listAllocations(prisma, userId, 10), listGoals(prisma, userId)]);
  const active = overview.envelopes.filter((e) => e.active);
  const today = todayIso();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">Enveloppes</h1>
        <div className="flex gap-2">
          <Link href="/repartition" className="btn-primary">Assistant de répartition</Link>
          <Link href="/repartition/profils" className="btn-secondary">Profils</Link>
        </div>
      </div>

      {firstParam(sp.reparti) && (
        <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-pos">
          Répartition appliquée. Aucun paiement n&apos;a été déclenché : seule l&apos;affectation interne a changé.
        </p>
      )}

      <section className="grid gap-3 sm:grid-cols-3" data-testid="allocation-overview">
        <div className="card"><p className="text-sm text-muted">Solde Wallet</p><p className="tabular text-xl font-semibold">{formatFCFA(overview.wallet)}</p></div>
        <div className="card"><p className="text-sm text-muted">Affecté aux enveloppes</p><p className="tabular text-xl font-semibold">{formatFCFA(overview.allocated)}</p></div>
        <div className="card">
          <p className="text-sm text-muted">Argent libre (non affecté)</p>
          <p className={`tabular text-xl font-semibold ${overview.free < 0 ? "text-neg" : "text-pos"}`}>{formatFCFA(overview.free)}</p>
          {overview.free < 0 && <p className="text-xs text-neg">Les enveloppes dépassent le Wallet : libérez ou corrigez des affectations.</p>}
        </div>
      </section>

      {pending.length > 0 && (
        <Link href="/repartition" className="card flex items-center justify-between border-amber-300 bg-amber-50 hover:border-warn" data-testid="pending-banner">
          <span className="text-sm"><strong>{pending.length} encaissement(s)</strong> à répartir ({formatFCFA(pending.reduce((s, t) => s + t.amount, 0))})</span>
          <span className="text-sm font-semibold text-warn">Répartir →</span>
        </Link>
      )}

      <ul className="grid gap-3 md:grid-cols-2" data-testid="envelopes-list">
        {overview.envelopes.map((e) => {
          const envGoals = goals.filter((g) => g.envelopeId === e.id);
          const low = e.alertThreshold !== null && e.balance < e.alertThreshold;
          return (
            <li key={e.id} className={`card ${e.active ? "" : "opacity-60"}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link href={`/enveloppes/${e.id}`} className="font-semibold hover:underline">{e.name}</Link>
                  {!e.active && <Badge className="ml-1 bg-surface text-muted">Désactivée</Badge>}
                  {low && <Badge className="ml-1 bg-red-50 text-neg">Sous le seuil</Badge>}
                  <p className="text-xs text-muted">{e.description}</p>
                </div>
                <p className="tabular shrink-0 text-lg font-semibold">{formatFCFA(e.balance)}</p>
              </div>
              {envGoals.length > 0 && (
                <p className="mt-1 text-xs text-muted">Objectifs : {envGoals.map((g) => `${g.name} (${formatFCFA(g.saved)})`).join(", ")}</p>
              )}
            </li>
          );
        })}
      </ul>

      <section className="card">
        <h2 className="mb-3 font-semibold">Affecter, libérer ou transférer</h2>
        <MoveForm envelopes={active.map((e) => ({ id: e.id, name: e.name, balance: e.balance }))} today={today} free={overview.free} />
      </section>

      <section className="card">
        <h2 className="mb-2 font-semibold">Dernières répartitions</h2>
        {allocations.length === 0 ? (
          <p className="text-sm text-muted">Aucune répartition pour l&apos;instant.</p>
        ) : (
          <ul className="divide-y divide-line text-sm" data-testid="allocations-list">
            {allocations.map((a) => (
              <li key={a.id} className="py-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {formatDateFr(fromDbDate(a.date))} · {formatFCFA(a.baseAmount)}
                    {a.profileName && ` · profil ${a.profileName}`}
                    {" "}
                    {a.status === "APPLIQUEE" ? <Badge className="bg-emerald-50 text-pos">Appliquée</Badge>
                      : a.status === "REFUSEE" ? <Badge className="bg-surface text-muted">Refusée</Badge>
                      : <Badge className="bg-red-50 text-neg">Annulée</Badge>}
                  </span>
                  {a.status === "APPLIQUEE" && <CancelAllocationButton id={a.id} />}
                </div>
                {a.movements.length > 0 && (
                  <p className="text-xs text-muted">
                    {a.movements.filter((m) => m.kind === "REPARTITION").map((m) => `${m.envelope.name} ${formatFCFA(m.amount)}`).join(" · ")}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <details className="card">
        <summary className="cursor-pointer font-semibold">+ Nouvelle enveloppe</summary>
        <div className="mt-3"><CreateEnvelopeForm /></div>
      </details>
    </div>
  );
}
