import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { formatFCFA } from "@/lib/money";
import { formatDateFr, todayIso } from "@/lib/periods";
import { fromDbDate } from "@/lib/wallet/service";
import { getOrder } from "@/lib/orders/service";
import { orderReserve, pendingReceipts } from "@/lib/envelopes/service";
import { listFollowUps } from "@/lib/pilotage/followups";
import { listFeedback } from "@/lib/pilotage/feedback";
import { FollowUpItem, NewFollowUpForm } from "@/components/followups";
import { FeedbackForm, FeedbackItem } from "@/components/feedback";
import { ACTIVITY_LABELS, STEP_STATUS_LABELS, lineOverBudget } from "@/lib/orders/calc";
import { deleteStepAction, moveStepAction } from "@/app/actions/orders";
import { AlertBadge, Badge, OrderStatusBadge, PaymentBadge, ProgressBar } from "@/components/badges";
import {
  AddChargeForm,
  AddStepForm,
  EditChargeForm,
  EditOrderForm,
  EditStepForm,
  PayChargeForm,
  PaymentForm,
  RefundForm,
  StepStatusSelect,
} from "./order-forms";

const dateTime = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Douala" });

const DEFAULT_REVENUE: Record<string, string> = { VENTE_PRODUIT: "Vente de gadget", COMMISSION: "Commission de mise en relation" };

function signed(n: number) {
  return `${n > 0 ? "+" : ""}${formatFCFA(n)}`;
}

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { userId } = await requireUser();
  const { id } = await params;
  const today = todayIso();
  const order = await getOrder(prisma, userId, id, today);
  if (!order) notFound();

  const [categories, reserve, pending, followUps, feedbacks] = await Promise.all([
    prisma.category.findMany({ where: { userId, active: true, code: null }, orderBy: { name: "asc" } }),
    orderReserve(prisma, order.id),
    pendingReceipts(prisma, userId),
    listFollowUps(prisma, userId, { orderId: order.id }, today),
    listFeedback(prisma, userId, { orderId: order.id }),
  ]);
  const toAllocate = pending.filter((t) => t.orderId === order.id);
  const revenueCats = categories.filter((c) => c.group === "REVENU_PRO" && c.direction === "IN").map((c) => ({ id: c.id, name: c.name }));
  const expenseCats = categories.filter((c) => c.direction === "OUT").map((c) => ({ id: c.id, name: c.name }));
  const defaultRevenue = revenueCats.find((c) => c.name === (DEFAULT_REVENUE[order.activity] ?? "Paiement client"))?.id ?? revenueCats[0]?.id ?? "";
  const isService = order.activity !== "VENTE_PRODUIT" && order.activity !== "COMMISSION";
  const overLines = order.chargeLines.filter(lineOverBudget).sort((a, b) => b.actual - b.planned - (a.actual - a.planned));

  return (
    <div className="space-y-4">
      <Link href="/commandes" className="text-sm text-brand underline">← Commandes</Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">{order.title}</h1>
          <p className="text-sm text-muted">
            <Link href={`/clients/${order.client.id}`} className="text-brand underline">{order.client.name}</Link>
            {" · "}{ACTIVITY_LABELS[order.activity]} · {isService ? "commandée le" : "le"} {formatDateFr(order.orderDateIso)}
            {order.dueIso && ` · livraison prévue le ${formatDateFr(order.dueIso)}`}
            {order.paymentDueIso && ` · paiement attendu le ${formatDateFr(order.paymentDueIso)}`}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            <OrderStatusBadge status={order.status} />
            <PaymentBadge status={order.money.status} />
            {order.deliveryLate && <AlertBadge>Livraison en retard</AlertBadge>}
            {order.paymentLate && <AlertBadge>Paiement en retard</AlertBadge>}
            {order.charges.overBudget && <AlertBadge>Budget dépassé de {formatFCFA(order.charges.variance)}</AlertBadge>}
          </div>
        </div>
      </div>

      <section className="grid gap-3 sm:grid-cols-4" data-testid="order-money">
        <div className="card">
          <p className="text-sm text-muted">{order.activity === "COMMISSION" ? "Commission attendue" : "Montant convenu"}</p>
          <p className="tabular text-xl font-semibold">{formatFCFA(order.agreedPrice)}</p>
        </div>
        <div className="card">
          <p className="text-sm text-muted">Encaissé</p>
          <p className="tabular text-xl font-semibold text-pos" data-testid="order-paid">{formatFCFA(order.money.paid)}</p>
        </div>
        <div className="card">
          <p className="text-sm text-muted">Reste à recevoir</p>
          <p className={`tabular text-xl font-semibold ${order.money.remaining > 0 ? "text-warn" : ""}`} data-testid="order-remaining">
            {formatFCFA(order.money.remaining)}
          </p>
          {order.money.overpaid > 0 && <p className="text-xs text-neg">Trop-perçu à rembourser : {formatFCFA(order.money.overpaid)}</p>}
        </div>
        <div className="card">
          <p className="text-sm text-muted">Progression</p>
          <div className="mt-2" data-testid="order-progress"><ProgressBar value={order.progress} /></div>
          {order.lateSteps > 0 && <p className="mt-1 text-xs text-neg">{order.lateSteps} étape(s) en retard</p>}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* ---------- Paiements ---------- */}
        <section className="card space-y-3">
          <h2 className="font-semibold">Paiements reçus</h2>
          {order.transactions.length === 0 ? (
            <p className="text-sm text-muted">Aucun paiement enregistré.</p>
          ) : (
            <ul className="divide-y divide-line text-sm" data-testid="payments-list">
              {order.transactions.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-2 py-2">
                  <Link href={`/operations/${t.id}`} className={`hover:underline ${t.reversedBy || t.kind === "REVERSAL" ? "text-muted" : ""}`}>
                    {formatDateFr(fromDbDate(t.date))} · {t.kind === "REVERSAL" ? "Annulation" : t.category.name}
                    {t.description && <span className="text-muted"> — {t.description}</span>}
                    {t.reversedBy && <Badge className="ml-1 bg-surface text-muted">Annulé</Badge>}
                  </Link>
                  <span className={`tabular shrink-0 font-medium ${t.direction === "IN" ? "text-pos" : "text-neg"}`}>
                    {t.direction === "IN" ? "+" : "−"}{formatFCFA(t.amount)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {toAllocate.length > 0 && (
            <div className="rounded-lg bg-amber-50 p-3 text-sm" data-testid="order-to-allocate">
              {toAllocate.map((t) => (
                <p key={t.id}>
                  Paiement de {formatFCFA(t.amount)} non réparti.{" "}
                  <Link href={`/repartition?tx=${t.id}`} className="font-semibold text-warn underline">Répartir entre les enveloppes →</Link>
                </p>
              ))}
            </div>
          )}
          {order.status !== "ANNULEE" && (
            <div className="border-t border-line pt-3">
              <h3 className="mb-2 text-sm font-medium">Enregistrer un paiement (acompte, solde…)</h3>
              <PaymentForm orderId={order.id} categories={revenueCats} defaultCategoryId={defaultRevenue} today={today} suggested={order.money.remaining} />
            </div>
          )}
          {order.money.paid > 0 && (
            <details className="border-t border-line pt-3">
              <summary className="cursor-pointer text-sm text-muted">Rembourser le client</summary>
              <div className="mt-3"><RefundForm orderId={order.id} today={today} /></div>
            </details>
          )}
        </section>

        {/* ---------- Rentabilité ---------- */}
        <section className="card space-y-3" data-testid="order-margins">
          <h2 className="font-semibold">{order.status === "TERMINEE" ? "Analyse après livraison" : "Rentabilité"}</h2>
          <dl className="grid grid-cols-[1fr_auto] gap-y-1 text-sm">
            <dt>Charges prévues</dt><dd className="tabular text-right">{formatFCFA(order.charges.planned)}</dd>
            <dt>Charges réellement payées</dt><dd className="tabular text-right">{formatFCFA(order.charges.actual)}</dd>
            <dt className="text-muted">Réservé pour les charges (enveloppe)</dt><dd className="tabular text-right text-muted" data-testid="order-reserve">{formatFCFA(reserve)}</dd>
            <dt>Écart</dt>
            <dd className={`tabular text-right ${order.charges.overBudget ? "text-neg" : "text-pos"}`}>
              {signed(order.charges.variance)}{order.charges.variancePct !== null && ` (${order.charges.variancePct > 0 ? "+" : ""}${order.charges.variancePct} %)`}
            </dd>
            <dt className="mt-2 border-t border-line pt-2 font-medium">Marge prévue</dt>
            <dd className="tabular mt-2 border-t border-line pt-2 text-right font-medium">{formatFCFA(order.margins.plannedMargin)}</dd>
            <dt className="font-medium">Marge réelle</dt>
            <dd className={`tabular text-right font-semibold ${order.margins.actualMargin < 0 ? "text-neg" : "text-pos"}`}>{formatFCFA(order.margins.actualMargin)}</dd>
            <dt className="text-muted">Marge encaissée à ce jour</dt>
            <dd className="tabular text-right text-muted">{formatFCFA(order.margins.cashMargin)}</dd>
          </dl>
          <p className="text-xs text-muted">
            Marges « activité » : montant convenu − charges. La marge encaissée (trésorerie) compare ce qui a été reçu à ce qui a
            été dépensé : un acompte améliore la trésorerie sans rendre le projet bénéficiaire.
          </p>
          {overLines.length > 0 && (
            <div className="rounded-lg bg-red-50 p-3 text-sm">
              <p className="font-medium text-neg">Principales causes d&apos;écart</p>
              <ul className="mt-1 list-disc pl-5">
                {overLines.map((l) => (
                  <li key={l.id}>
                    {l.label}{l.unplanned && " (imprévu)"} : {signed(l.actual - l.planned)}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>

      {/* ---------- Étapes ---------- */}
      {(isService || order.steps.length > 0) && (
        <section className="card space-y-3">
          <h2 className="font-semibold">Étapes</h2>
          {order.steps.length === 0 ? (
            <p className="text-sm text-muted">Aucune étape. Une vente simple peut se passer d&apos;étapes ; un projet en compte plusieurs.</p>
          ) : (
            <ol className="divide-y divide-line" data-testid="steps-list">
              {order.steps.map((s, i) => (
                <li key={s.id} className="py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className={`font-medium ${s.status === "TERMINEE" ? "text-muted line-through" : ""}`}>
                        {i + 1}. {s.title} {s.late && <AlertBadge>En retard</AlertBadge>}
                        {s.status === "BLOQUEE" && <Badge className="ml-1 bg-red-50 text-neg">{STEP_STATUS_LABELS.BLOQUEE}</Badge>}
                      </p>
                      <p className="text-xs text-muted">
                        {s.dueIso ? `Échéance : ${formatDateFr(s.dueIso)}` : "Sans échéance"}
                        {s.description && ` · ${s.description}`}
                        {s.notes && ` · ${s.notes}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <StepStatusSelect id={s.id} status={s.status} />
                      <form action={moveStepAction}>
                        <input type="hidden" name="id" value={s.id} />
                        <input type="hidden" name="direction" value="up" />
                        <button type="submit" disabled={i === 0} className="btn-secondary px-2 py-1" aria-label={`Monter l'étape ${s.title}`}>↑</button>
                      </form>
                      <form action={moveStepAction}>
                        <input type="hidden" name="id" value={s.id} />
                        <input type="hidden" name="direction" value="down" />
                        <button type="submit" disabled={i === order.steps.length - 1} className="btn-secondary px-2 py-1" aria-label={`Descendre l'étape ${s.title}`}>↓</button>
                      </form>
                    </div>
                  </div>
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs text-brand">Modifier</summary>
                    <div className="mt-2 space-y-2">
                      <EditStepForm
                        step={{
                          id: s.id,
                          title: s.title,
                          description: s.description,
                          startDate: s.startDate ? fromDbDate(s.startDate) : "",
                          dueDate: s.dueIso ?? "",
                          notes: s.notes,
                          status: s.status,
                        }}
                      />
                      <form action={deleteStepAction}>
                        <input type="hidden" name="id" value={s.id} />
                        <button type="submit" className="text-xs text-neg underline">Supprimer l&apos;étape</button>
                      </form>
                    </div>
                  </details>
                </li>
              ))}
            </ol>
          )}
          <details className="border-t border-line pt-3" open={order.steps.length === 0 && isService}>
            <summary className="cursor-pointer text-sm font-medium">+ Ajouter une étape</summary>
            <div className="mt-3"><AddStepForm orderId={order.id} /></div>
          </details>
        </section>
      )}

      {/* ---------- Charges ---------- */}
      <section className="card space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">Charges : prévu / réel</h2>
          <p className="tabular text-sm">
            {formatFCFA(order.charges.actual)} dépensés sur {formatFCFA(order.charges.planned)} prévus
          </p>
        </div>
        {order.chargeLines.length === 0 ? (
          <p className="text-sm text-muted">Aucune charge. Ajoutez les coûts prévus (sous-traitance, domaine, matériel…).</p>
        ) : (
          <ul className="divide-y divide-line" data-testid="charges-list">
            {order.chargeLines.map((c) => {
              const over = lineOverBudget(c);
              return (
                <li key={c.id} className="py-2">
                  <div className="grid gap-1 sm:grid-cols-[1fr_auto] sm:items-center">
                    <div>
                      <p className="font-medium">
                        {c.label} {c.unplanned && <Badge className="bg-amber-50 text-warn">Imprévu</Badge>}
                        {over && <AlertBadge>Dépassement {formatFCFA(c.actual - c.planned)}</AlertBadge>}
                      </p>
                      <p className="text-xs text-muted">{c.category.name}{c.comment && ` · ${c.comment}`}</p>
                    </div>
                    <p className="tabular text-sm sm:text-right">
                      <span className="text-muted">prévu</span> {formatFCFA(c.planned)} · <span className="text-muted">réel</span>{" "}
                      <span className={over ? "font-semibold text-neg" : "font-semibold"}>{formatFCFA(c.actual)}</span>
                      {c.actual > 0 && <Badge className="ml-1 bg-emerald-50 text-pos">Payé</Badge>}
                    </p>
                  </div>
                  {c.transactions.length > 0 && (
                    <ul className="mt-1 text-xs text-muted">
                      {c.transactions.map((t) => (
                        <li key={t.id}>
                          <Link href={`/operations/${t.id}`} className="hover:underline">
                            {formatDateFr(fromDbDate(t.date))} · {t.kind === "REVERSAL" ? "annulation" : "dépense"} {t.direction === "OUT" ? "−" : "+"}{formatFCFA(t.amount)}
                            {t.reversedBy && " (annulée)"}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="mt-1 flex flex-wrap gap-3">
                    <PayChargeForm chargeId={c.id} suggested={Math.max(c.planned - c.actual, 0)} today={today} />
                  </div>
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs text-brand">Modifier la ligne</summary>
                    <EditChargeForm
                      charge={{ id: c.id, label: c.label, categoryId: c.category.id, plannedAmount: c.plannedAmount, comment: c.comment }}
                      categories={expenseCats}
                    />
                  </details>
                </li>
              );
            })}
          </ul>
        )}
        <details className="border-t border-line pt-3">
          <summary className="cursor-pointer text-sm font-medium">+ Ajouter une charge (prévue ou imprévue)</summary>
          <div className="mt-3"><AddChargeForm orderId={order.id} categories={expenseCats} /></div>
        </details>
        <p className="text-xs text-muted">
          Payer une charge crée la sortie correspondante dans le Wallet : ne la saisissez pas une seconde fois dans les opérations.
        </p>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card" data-testid="order-followups">
          <h2 className="font-semibold">Suivi client (relances)</h2>
          {followUps.length === 0 ? (
            <p className="text-sm text-muted">
              {order.activity === "COMMISSION" ? "Pas de relance automatique pour une commission." : "Les relances seront programmées à la livraison (statut « Terminée / livrée »)."}
            </p>
          ) : (
            <ul className="divide-y divide-line">{followUps.map((f) => <FollowUpItem key={f.id} f={f} today={today} showClient={false} />)}</ul>
          )}
          <details className="mt-2 border-t border-line pt-2">
            <summary className="cursor-pointer text-sm font-medium">+ Programmer une relance</summary>
            <div className="mt-2"><NewFollowUpForm clientId={order.client.id} orderId={order.id} today={today} /></div>
          </details>
        </section>
        <section className="card" data-testid="order-feedback">
          <h2 className="font-semibold">Retours du client</h2>
          {feedbacks.length === 0 ? <p className="text-sm text-muted">Aucun retour sur cette prestation.</p> : (
            <ul className="divide-y divide-line">{feedbacks.map((f) => <FeedbackItem key={f.id} f={f} today={today} showClient={false} />)}</ul>
          )}
          <details className="mt-2 border-t border-line pt-2">
            <summary className="cursor-pointer text-sm font-medium">+ Enregistrer un retour</summary>
            <div className="mt-2"><FeedbackForm orderId={order.id} today={today} /></div>
          </details>
        </section>
      </div>

      <details className="card">
        <summary className="cursor-pointer font-semibold">Modifier la commande</summary>
        <div className="mt-4">
          <EditOrderForm
            order={{
              id: order.id,
              activity: order.activity,
              title: order.title,
              description: order.description,
              orderDate: order.orderDateIso,
              agreedPrice: order.agreedPrice,
              dueDate: order.dueIso ?? "",
              paymentDueDate: order.paymentDueIso ?? "",
              status: order.status,
              notes: order.notes,
            }}
          />
        </div>
      </details>

      <section className="card">
        <h2 className="mb-2 font-semibold">Historique</h2>
        <ul className="divide-y divide-line text-sm" data-testid="order-history">
          {order.events.map((e) => (
            <li key={e.id} className="flex flex-wrap justify-between gap-x-3 py-1.5">
              <span>{e.detail}</span>
              <span className="text-xs text-muted">{dateTime.format(e.createdAt)}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
