import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { formatFCFA, parseAmount } from "@/lib/money";
import { formatDateFr, todayIso } from "@/lib/periods";
import { firstParam, type SearchParams } from "@/lib/period-params";
import { WalletError, fromDbDate } from "@/lib/wallet/service";
import { buildProposal, getAllocationOverview, listProfiles, pendingReceipts, type Proposal } from "@/lib/envelopes/service";
import { ADVICE_DISCLAIMER } from "@/lib/envelopes/calc";
import { refuseAllocationAction } from "@/app/actions/envelopes";
import { AllocationEditor } from "./editor";

export default async function RepartitionPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { userId } = await requireUser();
  const sp = await searchParams;
  const overview = await getAllocationOverview(prisma, userId);
  if (overview.envelopes.length === 0) {
    return (
      <div className="card space-y-2">
        <h1 className="text-xl font-bold">Assistant de répartition</h1>
        <p className="text-sm">Mettez d&apos;abord en place vos caisses.</p>
        <Link href="/caisses" className="btn-primary">Aller aux caisses</Link>
      </div>
    );
  }

  const txId = firstParam(sp.tx);
  const amountParam = firstParam(sp.montant);
  const profileId = firstParam(sp.profil);
  const [pending, profiles] = await Promise.all([pendingReceipts(prisma, userId), listProfiles(prisma, userId)]);

  let proposal: Proposal | null = null;
  let error: string | null = null;
  if (txId || amountParam) {
    try {
      proposal = await buildProposal(prisma, userId, { transactionId: txId, amount: amountParam ? parseAmount(amountParam) : null, profileId });
    } catch (e) {
      if (e instanceof WalletError) error = e.message;
      else throw e;
    }
  }
  const active = overview.envelopes.filter((e) => e.active);
  const today = todayIso();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">Assistant de répartition</h1>
          <p className="text-sm text-muted">Argent non réservé dans le Wallet : <strong className="tabular text-ink">{formatFCFA(overview.free)}</strong></p>
        </div>
        <Link href="/repartition/profils" className="btn-secondary">Gérer les profils</Link>
      </div>

      <p className="rounded-lg border border-line bg-white px-3 py-2 text-xs text-muted">{ADVICE_DISCLAIMER}</p>

      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-neg">{error}</p>}

      {proposal ? (
        <section className="card space-y-3" data-testid="proposal">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold">Proposition pour {formatFCFA(proposal.amount)}</h2>
              <p className="text-sm text-muted">
                {proposal.orderTitle ? <>Encaissement de la commande « {proposal.orderTitle} »</> : txId ? "Encaissement" : "Argent non réservé"}
                {" · "}profil « {proposal.profileName} »
              </p>
            </div>
            <form method="get" className="flex items-end gap-2">
              {txId && <input type="hidden" name="tx" value={txId} />}
              {amountParam && <input type="hidden" name="montant" value={amountParam} />}
              <div>
                <label className="label" htmlFor="profil">Profil</label>
                <select id="profil" name="profil" defaultValue={proposal.profileId} className="field py-2">
                  {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}{p.isDefault ? " (par défaut)" : ""}</option>)}
                </select>
              </div>
              <button type="submit" className="btn-secondary">Recalculer</button>
            </form>
          </div>

          {proposal.reserve && (
            <p className="rounded-lg bg-blue-50 px-3 py-2 text-sm" data-testid="reserve-info">
              Charges de la commande encore à payer : <strong>{formatFCFA(proposal.reserve.unpaidCharges)}</strong>
              {proposal.reserve.alreadyReserved > 0 && <>, dont {formatFCFA(proposal.reserve.alreadyReserved)} déjà réservés</>}.
              {proposal.reserve.amount > 0
                ? <> On en réserve d&apos;abord <strong>{formatFCFA(proposal.reserve.amount)}</strong> (part de cet encaissement), pour ne pas répartir l&apos;argent qui doit payer un prestataire.</>
                : <> Rien de plus à réserver.</>}
            </p>
          )}

          <AllocationEditor
            key={`${proposal.profileId}-${proposal.transactionId}-${proposal.amount}`}
            amount={proposal.amount}
            transactionId={proposal.transactionId}
            profileName={proposal.profileName}
            today={today}
            free={overview.free}
            lines={active.map((e) => {
              const l = proposal!.lines.find((x) => x.envelopeId === e.id);
              return { envelopeId: e.id, name: e.name, description: e.description, amount: l?.amount ?? 0, reason: l?.reason ?? "" };
            })}
          />

          <div className="flex flex-wrap gap-3 border-t border-line pt-3 text-sm">
            {txId && (
              <form action={refuseAllocationAction}>
                <input type="hidden" name="transactionId" value={txId} />
                <button type="submit" className="text-muted underline">Refuser : laisser ce montant en argent non réservé</button>
              </form>
            )}
            <Link href="/repartition" className="text-muted underline">Plus tard</Link>
          </div>
        </section>
      ) : null}

      <section className="card">
        <h2 className="mb-2 font-semibold">Encaissements à répartir</h2>
        {pending.length === 0 ? (
          <p className="text-sm text-muted">Aucun encaissement en attente. Chaque paiement client reçu apparaîtra ici.</p>
        ) : (
          <ul className="divide-y divide-line text-sm" data-testid="pending-list">
            {pending.map((t) => (
              <li key={t.id}>
                <Link href={`/repartition?tx=${t.id}`} className={`flex items-center justify-between gap-3 py-2 hover:bg-surface ${t.id === txId ? "font-semibold" : ""}`}>
                  <span>
                    {formatDateFr(fromDbDate(t.date))} · {t.category.name}
                    {t.order && <span className="text-muted"> · {t.order.title}</span>}
                  </span>
                  <span className="tabular text-pos">+{formatFCFA(t.amount)} →</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card">
        <h2 className="mb-2 font-semibold">Répartir de l&apos;argent non réservé</h2>
        <form method="get" className="flex flex-wrap items-end gap-2">
          <div>
            <label className="label" htmlFor="montant">Montant (FCFA)</label>
            <input id="montant" name="montant" inputMode="numeric" required className="field tabular w-48" />
          </div>
          <button type="submit" className="btn-secondary">Proposer une répartition</button>
        </form>
      </section>
    </div>
  );
}
