"use client";

import { useActionState, useRef, useState } from "react";
import {
  addChargeAction,
  addStepAction,
  deleteChargeAction,
  payChargeAction,
  recordPaymentAction,
  refundAction,
  stepStatusAction,
  updateChargeAction,
  updateOrderAction,
  updateStepAction,
} from "@/app/actions/orders";
import { ActionForm, FormMessage, SubmitButton, type FormState } from "@/components/form";
import { ACTIVITIES, ACTIVITY_LABELS, ORDER_STATUS_LABELS, STEP_STATUS_LABELS, type StepStatus } from "@/lib/orders/calc";

type Opt = { id: string; name: string };

/** Formulaire qui se vide après un succès (pour enchaîner les saisies). */
function useResettingAction(fn: (p: FormState, fd: FormData) => Promise<FormState>) {
  const ref = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(async (prev: FormState, fd: FormData) => {
    const result = await fn(prev, fd);
    if (result?.ok) ref.current?.reset();
    return result;
  }, undefined);
  return { ref, state, action, pending };
}

export function PaymentForm({ orderId, categories, defaultCategoryId, today, suggested }: {
  orderId: string;
  categories: Opt[];
  defaultCategoryId: string;
  today: string;
  suggested: number;
}) {
  const { ref, state, action, pending } = useResettingAction(recordPaymentAction);
  return (
    <ActionForm ref={ref} action={action} pending={pending} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="orderId" value={orderId} />
      <div>
        <label className="label" htmlFor="pay-amount">Montant reçu (FCFA)</label>
        <input id="pay-amount" name="amount" inputMode="numeric" required placeholder={suggested > 0 ? `reste ${suggested}` : ""} className="field tabular" />
      </div>
      <div>
        <label className="label" htmlFor="pay-date">Date</label>
        <input id="pay-date" name="date" type="date" required defaultValue={today} className="field" />
      </div>
      <div>
        <label className="label" htmlFor="pay-cat">Catégorie</label>
        <select id="pay-cat" name="categoryId" defaultValue={defaultCategoryId} className="field">
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="pay-desc">Moyen / note <span className="font-normal text-muted">(facultatif)</span></label>
        <input id="pay-desc" name="description" placeholder="ex. acompte Orange Money" className="field" />
      </div>
      <div className="sm:col-span-2 space-y-2">
        <FormMessage state={state} />
        <SubmitButton className="btn-primary">Enregistrer le paiement</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function RefundForm({ orderId, today }: { orderId: string; today: string }) {
  const { ref, state, action, pending } = useResettingAction(refundAction);
  return (
    <ActionForm ref={ref} action={action} pending={pending} className="grid gap-3 sm:grid-cols-3">
      <input type="hidden" name="orderId" value={orderId} />
      <div>
        <label className="label" htmlFor="ref-amount">Montant remboursé</label>
        <input id="ref-amount" name="amount" inputMode="numeric" required className="field tabular" />
      </div>
      <div>
        <label className="label" htmlFor="ref-date">Date</label>
        <input id="ref-date" name="date" type="date" required defaultValue={today} className="field" />
      </div>
      <div>
        <label className="label" htmlFor="ref-desc">Motif</label>
        <input id="ref-desc" name="description" className="field" />
      </div>
      <div className="sm:col-span-3 space-y-2">
        <FormMessage state={state} />
        <SubmitButton className="btn-secondary">Enregistrer le remboursement</SubmitButton>
      </div>
    </ActionForm>
  );
}

// ---------- Étapes ----------

export function StepStatusSelect({ id, status }: { id: string; status: StepStatus }) {
  const ref = useRef<HTMLFormElement>(null);
  // key={status} : React 19 remet le formulaire à zéro après l'action ; on le recrée avec le nouveau statut.
  return (
    <form key={status} ref={ref} action={stepStatusAction}>
      <input type="hidden" name="id" value={id} />
      <select
        name="status"
        aria-label="Statut de l'étape"
        defaultValue={status}
        onChange={() => ref.current?.requestSubmit()}
        className="field w-auto py-1 text-sm"
      >
        {Object.entries(STEP_STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </form>
  );
}

function StepFields({ prefix, step }: { prefix: string; step?: { title: string; description: string; startDate: string; dueDate: string; notes: string } }) {
  return (
    <>
      <div className="sm:col-span-2">
        <label className="label" htmlFor={`${prefix}-title`}>Titre</label>
        <input id={`${prefix}-title`} name="title" required minLength={2} defaultValue={step?.title} className="field" />
      </div>
      <div>
        <label className="label" htmlFor={`${prefix}-start`}>Début <span className="font-normal text-muted">(facultatif)</span></label>
        <input id={`${prefix}-start`} name="startDate" type="date" defaultValue={step?.startDate} className="field" />
      </div>
      <div>
        <label className="label" htmlFor={`${prefix}-due`}>Échéance</label>
        <input id={`${prefix}-due`} name="dueDate" type="date" defaultValue={step?.dueDate} className="field" />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor={`${prefix}-desc`}>Description</label>
        <input id={`${prefix}-desc`} name="description" defaultValue={step?.description} className="field" />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor={`${prefix}-notes`}>Notes</label>
        <input id={`${prefix}-notes`} name="notes" defaultValue={step?.notes} className="field" />
      </div>
    </>
  );
}

export function AddStepForm({ orderId }: { orderId: string }) {
  const { ref, state, action, pending } = useResettingAction(addStepAction);
  return (
    <ActionForm ref={ref} action={action} pending={pending} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="orderId" value={orderId} />
      <StepFields prefix="new-step" />
      <div className="sm:col-span-2 space-y-2">
        <FormMessage state={state} />
        <SubmitButton className="btn-secondary">Ajouter l&apos;étape</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function EditStepForm({ step }: { step: { id: string; title: string; description: string; startDate: string; dueDate: string; notes: string; status: StepStatus } }) {
  const [state, action, pending] = useActionState(updateStepAction, undefined);
  return (
    <ActionForm action={action} pending={pending} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="id" value={step.id} />
      <input type="hidden" name="status" value={step.status} />
      <StepFields prefix={`step-${step.id}`} step={step} />
      <div className="sm:col-span-2 space-y-2">
        <FormMessage state={state} />
        <SubmitButton className="btn-secondary">Enregistrer l&apos;étape</SubmitButton>
      </div>
    </ActionForm>
  );
}

// ---------- Charges ----------

export function AddChargeForm({ orderId, categories }: { orderId: string; categories: Opt[] }) {
  const { ref, state, action, pending } = useResettingAction(addChargeAction);
  return (
    <ActionForm ref={ref} action={action} pending={pending} className="grid gap-3 sm:grid-cols-[2fr_1.5fr_1fr]">
      <input type="hidden" name="orderId" value={orderId} />
      <div>
        <label className="label" htmlFor="ch-label">Libellé</label>
        <input id="ch-label" name="label" required minLength={2} placeholder="ex. Nom de domaine" className="field" />
      </div>
      <div>
        <label className="label" htmlFor="ch-cat">Catégorie</label>
        <select id="ch-cat" name="categoryId" required defaultValue="" className="field">
          <option value="" disabled>Choisir…</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="ch-planned">Montant prévu</label>
        <input id="ch-planned" name="plannedAmount" inputMode="numeric" required defaultValue="0" className="field tabular" />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor="ch-comment">Commentaire</label>
        <input id="ch-comment" name="comment" className="field" />
      </div>
      <label className="flex items-center gap-2 pt-6 text-sm">
        <input type="checkbox" name="unplanned" /> Imprévu
      </label>
      <div className="sm:col-span-3 space-y-2">
        <FormMessage state={state} />
        <SubmitButton className="btn-secondary">Ajouter la charge</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function PayChargeForm({ chargeId, suggested, today }: { chargeId: string; suggested: number; today: string }) {
  const [open, setOpen] = useState(false);
  // Après un paiement réussi, le formulaire se referme : évite d'enregistrer deux fois la même dépense.
  const [state, action, pending] = useActionState(async (prev: FormState, fd: FormData) => {
    const result = await payChargeAction(prev, fd);
    if (result?.ok) setOpen(false);
    return result;
  }, undefined);
  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="text-sm text-brand underline" onClick={() => setOpen(true)}>Enregistrer une dépense</button>
        {state?.ok && <span role="status" className="text-xs text-pos">{state.ok}</span>}
      </div>
    );
  }
  return (
    <ActionForm action={action} pending={pending} className="mt-2 grid gap-2 rounded-lg bg-surface p-3 sm:grid-cols-[1fr_1fr_2fr_auto] sm:items-end">
      <input type="hidden" name="id" value={chargeId} />
      <div>
        <label className="label" htmlFor={`pc-amount-${chargeId}`}>Montant payé</label>
        <input id={`pc-amount-${chargeId}`} name="amount" inputMode="numeric" required defaultValue={suggested > 0 ? suggested : ""} className="field tabular py-1.5" />
      </div>
      <div>
        <label className="label" htmlFor={`pc-date-${chargeId}`}>Date</label>
        <input id={`pc-date-${chargeId}`} name="date" type="date" required defaultValue={today} className="field py-1.5" />
      </div>
      <div>
        <label className="label" htmlFor={`pc-desc-${chargeId}`}>Note</label>
        <input id={`pc-desc-${chargeId}`} name="description" className="field py-1.5" />
      </div>
      <SubmitButton className="btn-primary py-2">Payer</SubmitButton>
      <div className="sm:col-span-4"><FormMessage state={state} /></div>
    </ActionForm>
  );
}

export function EditChargeForm({ charge, categories }: { charge: { id: string; label: string; categoryId: string; plannedAmount: number; comment: string }; categories: Opt[] }) {
  const [state, action, pending] = useActionState(updateChargeAction, undefined);
  const [delState, delAction, delPending] = useActionState(deleteChargeAction, undefined);
  return (
    <div className="mt-2 space-y-2 rounded-lg bg-surface p-3">
      <ActionForm action={action} pending={pending} className="grid gap-2 sm:grid-cols-[2fr_1.5fr_1fr]">
        <input type="hidden" name="id" value={charge.id} />
        <input name="label" aria-label="Libellé" required defaultValue={charge.label} className="field py-1.5" />
        <select name="categoryId" aria-label="Catégorie" defaultValue={charge.categoryId} className="field py-1.5">
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <input name="plannedAmount" aria-label="Montant prévu" inputMode="numeric" defaultValue={charge.plannedAmount} className="field tabular py-1.5" />
        <input name="comment" aria-label="Commentaire" defaultValue={charge.comment} placeholder="Commentaire" className="field py-1.5 sm:col-span-2" />
        <SubmitButton className="btn-secondary py-2">Enregistrer</SubmitButton>
        <div className="sm:col-span-3"><FormMessage state={state} /></div>
      </ActionForm>
      <ActionForm action={delAction} pending={delPending}>
        <input type="hidden" name="id" value={charge.id} />
        <SubmitButton className="text-sm text-neg underline" pendingText="Suppression…">Supprimer cette ligne</SubmitButton>
        <FormMessage state={delState} />
      </ActionForm>
    </div>
  );
}

// ---------- Commande ----------

export function EditOrderForm({ order }: {
  order: { id: string; activity: string; title: string; description: string; orderDate: string; agreedPrice: number; dueDate: string; paymentDueDate: string; status: string; notes: string };
}) {
  const [state, action, pending] = useActionState(updateOrderAction, undefined);
  return (
    <ActionForm action={action} pending={pending} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="id" value={order.id} />
      <div className="sm:col-span-2">
        <label className="label" htmlFor="o-title">Intitulé</label>
        <input id="o-title" name="title" required defaultValue={order.title} className="field" />
      </div>
      <div>
        <label className="label" htmlFor="o-status">Statut</label>
        <select id="o-status" name="status" defaultValue={order.status} className="field">
          {Object.entries(ORDER_STATUS_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="o-activity">Activité</label>
        <select id="o-activity" name="activity" defaultValue={order.activity} className="field">
          {ACTIVITIES.map((a) => <option key={a} value={a}>{ACTIVITY_LABELS[a]}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="o-price">Montant convenu (FCFA)</label>
        <input id="o-price" name="agreedPrice" inputMode="numeric" required defaultValue={order.agreedPrice} className="field tabular" />
      </div>
      <div>
        <label className="label" htmlFor="o-date">Date de commande</label>
        <input id="o-date" name="orderDate" type="date" required defaultValue={order.orderDate} className="field" />
      </div>
      <div>
        <label className="label" htmlFor="o-due">Livraison prévue</label>
        <input id="o-due" name="dueDate" type="date" defaultValue={order.dueDate} className="field" />
      </div>
      <div>
        <label className="label" htmlFor="o-paydue">Paiement attendu le</label>
        <input id="o-paydue" name="paymentDueDate" type="date" defaultValue={order.paymentDueDate} className="field" />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor="o-desc">Description</label>
        <textarea id="o-desc" name="description" rows={2} defaultValue={order.description} className="field" />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor="o-notes">Notes</label>
        <textarea id="o-notes" name="notes" rows={2} defaultValue={order.notes} className="field" />
      </div>
      <div className="sm:col-span-2 space-y-2">
        <p className="text-xs text-muted">Chaque modification du prix, des délais ou du statut est enregistrée dans l&apos;historique.</p>
        <FormMessage state={state} />
        <SubmitButton className="btn-primary">Enregistrer les modifications</SubmitButton>
      </div>
    </ActionForm>
  );
}
