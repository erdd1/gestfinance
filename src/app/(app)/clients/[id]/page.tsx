import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { formatFCFA } from "@/lib/money";
import { formatDateFr } from "@/lib/periods";
import { fromDbDate } from "@/lib/wallet/service";
import { clientTotals, listOrders } from "@/lib/orders/service";
import { ACTIVITY_LABELS } from "@/lib/orders/calc";
import { archiveClientAction } from "@/app/actions/orders";
import { AlertBadge, OrderStatusBadge, PaymentBadge, ProgressBar } from "@/components/badges";
import { ClientForm } from "../client-form";
import { todayIso } from "@/lib/periods";
import { clientContactSummary, listFollowUps } from "@/lib/pilotage/followups";
import { listFeedback } from "@/lib/pilotage/feedback";
import { FollowUpItem, NewFollowUpForm } from "@/components/followups";
import { FeedbackForm, FeedbackItem } from "@/components/feedback";

export default async function ClientPage({ params }: { params: Promise<{ id: string }> }) {
  const { userId } = await requireUser();
  const { id } = await params;
  const client = await prisma.client.findFirst({ where: { id, userId } });
  if (!client) notFound();
  const today = todayIso();
  const [orders, contact, followUps, feedbacks] = await Promise.all([
    listOrders(prisma, userId, { clientId: id }),
    clientContactSummary(prisma, userId, id),
    listFollowUps(prisma, userId, { clientId: id }, today),
    listFeedback(prisma, userId, { clientId: id }),
  ]);
  const openFollowUps = followUps.filter((f) => f.status === "A_FAIRE");
  const totals = clientTotals(orders);
  const rawDigits = (client.whatsapp || client.phone).replace(/\D/g, "");
  // Numéro camerounais saisi sans indicatif (9 chiffres) : WhatsApp exige le format international.
  const phoneDigits = rawDigits.length === 9 ? `237${rawDigits}` : rawDigits;

  return (
    <div className="space-y-4">
      <Link href="/clients" className="text-sm text-brand underline">← Clients</Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">{client.name}</h1>
          <p className="text-sm text-muted">
            {client.kind === "ENTREPRISE" ? "Entreprise / organisation" : "Particulier"}
            {client.source && ` · source : ${client.source}`}
            {client.firstContactDate && ` · premier contact le ${formatDateFr(fromDbDate(client.firstContactDate))}`}
          </p>
          <p className="mt-1 flex flex-wrap gap-3 text-sm">
            {client.phone && <a className="text-brand underline" href={`tel:${client.phone.replace(/\s/g, "")}`}>{client.phone}</a>}
            {phoneDigits && <a className="text-brand underline" href={`https://wa.me/${phoneDigits}`} target="_blank" rel="noreferrer">WhatsApp</a>}
            {client.email && <a className="text-brand underline" href={`mailto:${client.email}`}>{client.email}</a>}
          </p>
        </div>
        <Link href={`/commandes/nouvelle?client=${client.id}`} className="btn-primary">+ Nouvelle commande</Link>
      </div>

      <section className="grid gap-3 sm:grid-cols-3" data-testid="client-totals">
        <div className="card"><p className="text-sm text-muted">Total facturé</p><p className="tabular text-xl font-semibold">{formatFCFA(totals.billed)}</p></div>
        <div className="card"><p className="text-sm text-muted">Total encaissé</p><p className="tabular text-xl font-semibold text-pos">{formatFCFA(totals.paid)}</p></div>
        <div className="card">
          <p className="text-sm text-muted">Reste dû</p>
          <p className={`tabular text-xl font-semibold ${totals.remaining > 0 ? "text-warn" : ""}`}>{formatFCFA(totals.remaining)}</p>
          {totals.overdue > 0 && <AlertBadge>{totals.overdue} paiement(s) en retard</AlertBadge>}
        </div>
      </section>

      <section className="card text-sm" data-testid="client-contact">
        <p>
          <span className="text-muted">Dernier contact : </span>
          {contact.lastContact ? `${formatDateFr(contact.lastContact.date)}${contact.lastContact.channel ? ` (${contact.lastContact.channel})` : ""} — ${contact.lastContact.result}` : "—"}
        </p>
        <p>
          <span className="text-muted">Prochaine relance : </span>
          {contact.nextFollowUp ? `${formatDateFr(contact.nextFollowUp.date)} — ${contact.nextFollowUp.objective}` : "aucune"}
        </p>
      </section>

      <section className="card">
        <h2 className="mb-2 font-semibold">Historique des commandes</h2>
        {orders.length === 0 ? (
          <p className="text-sm text-muted">Aucune commande pour l&apos;instant.</p>
        ) : (
          <ul className="divide-y divide-line">
            {orders.map((o) => (
              <li key={o.id}>
                <Link href={`/commandes/${o.id}`} className="grid gap-1 py-3 hover:bg-surface sm:grid-cols-[1fr_auto] sm:items-center">
                  <div>
                    <p className="font-medium">{o.title}</p>
                    <p className="text-xs text-muted">{ACTIVITY_LABELS[o.activity]} · {formatDateFr(o.orderDateIso)}</p>
                    <div className="mt-1 flex flex-wrap gap-1"><OrderStatusBadge status={o.status} /><PaymentBadge status={o.money.status} /></div>
                  </div>
                  <div className="text-right text-sm">
                    <p className="tabular">{formatFCFA(o.agreedPrice)}</p>
                    {o.money.remaining > 0 && <p className="tabular text-xs text-warn">reste {formatFCFA(o.money.remaining)}</p>}
                    {o.steps.length > 0 && <div className="w-32"><ProgressBar value={o.progress} /></div>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card">
          <h2 className="font-semibold">Relances à faire</h2>
          {openFollowUps.length === 0 ? <p className="text-sm text-muted">Aucune relance prévue.</p> : (
            <ul className="divide-y divide-line">{openFollowUps.map((f) => <FollowUpItem key={f.id} f={f} today={today} showClient={false} />)}</ul>
          )}
          <details className="mt-2 border-t border-line pt-2">
            <summary className="cursor-pointer text-sm font-medium">+ Programmer une relance</summary>
            <div className="mt-2"><NewFollowUpForm clientId={client.id} today={today} /></div>
          </details>
        </section>
        <section className="card" id="retours">
          <h2 className="font-semibold">Retours et satisfaction</h2>
          {feedbacks.length === 0 ? <p className="text-sm text-muted">Aucun retour enregistré.</p> : (
            <ul className="divide-y divide-line">{feedbacks.map((f) => <FeedbackItem key={f.id} f={f} today={today} showClient={false} />)}</ul>
          )}
          <details className="mt-2 border-t border-line pt-2">
            <summary className="cursor-pointer text-sm font-medium">+ Enregistrer un retour</summary>
            <div className="mt-2"><FeedbackForm clientId={client.id} orders={orders.map((o) => ({ id: o.id, title: o.title }))} today={today} /></div>
          </details>
        </section>
      </div>

      {(client.preferences || client.notes) && (
        <section className="card space-y-2 text-sm">
          {client.preferences && <p><span className="font-medium">Préférences : </span>{client.preferences}</p>}
          {client.notes && <p className="whitespace-pre-line"><span className="font-medium">Notes : </span>{client.notes}</p>}
        </section>
      )}

      <details className="card">
        <summary className="cursor-pointer font-semibold">Modifier la fiche</summary>
        <div className="mt-4">
          <ClientForm
            client={{
              id: client.id,
              name: client.name,
              kind: client.kind,
              phone: client.phone,
              whatsapp: client.whatsapp,
              email: client.email,
              address: client.address,
              firstContactDate: client.firstContactDate ? fromDbDate(client.firstContactDate) : "",
              source: client.source,
              status: client.status,
              preferences: client.preferences,
              notes: client.notes,
            }}
          />
        </div>
      </details>

      <form action={archiveClientAction}>
        <input type="hidden" name="id" value={client.id} />
        <input type="hidden" name="archived" value={String(!client.archived)} />
        <button type="submit" className="text-sm text-muted underline">
          {client.archived ? "Désarchiver ce client" : "Archiver ce client (il reste dans l'historique)"}
        </button>
      </form>
    </div>
  );
}
