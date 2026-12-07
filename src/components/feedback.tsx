"use client";

import { useActionState, useRef, useState } from "react";
import Link from "next/link";
import { saveFeedbackAction } from "@/app/actions/pilotage";
import { ActionForm, FormMessage, SubmitButton, type FormState } from "@/components/form";
import { ACTION_STATUS_LABELS, FEEDBACK_TYPE_LABELS, PROBLEM_TYPES, type FeedbackType } from "@/lib/pilotage/feedback";

export type FeedbackView = {
  id: string;
  dateIso: string;
  channel: string;
  type: FeedbackType;
  comment: string;
  author: string;
  rating: number | null;
  action: string;
  actionOwner: string;
  actionDueIso: string | null;
  actionStatus: keyof typeof ACTION_STATUS_LABELS;
  client: { id: string; name: string };
  order: { id: string; title: string } | null;
};

type Values = Partial<FeedbackView>;

export function FeedbackForm({ clientId, orderId, orders, today, value }: {
  clientId?: string;
  orderId?: string;
  /** Commandes du client, pour rattacher le retour à une prestation précise. */
  orders?: { id: string; title: string }[];
  today: string;
  value?: Values;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(async (p: FormState, fd: FormData) => {
    const r = await saveFeedbackAction(p, fd);
    if (r?.ok && !value) ref.current?.reset();
    return r;
  }, undefined);
  const k = value?.id ?? orderId ?? clientId ?? "new";
  return (
    <ActionForm ref={ref} action={action} pending={pending} className="grid gap-3 sm:grid-cols-2">
      {value?.id && <input type="hidden" name="id" value={value.id} />}
      {clientId && <input type="hidden" name="clientId" value={clientId} />}
      {orderId ? (
        <input type="hidden" name="orderId" value={orderId} />
      ) : orders && orders.length > 0 && !value ? (
        <div className="sm:col-span-2">
          <label className="label" htmlFor={`fb-order-${k}`}>Prestation concernée</label>
          <select id={`fb-order-${k}`} name="orderId" defaultValue="" className="field">
            <option value="">Aucune en particulier</option>
            {orders.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}
          </select>
        </div>
      ) : null}
      <div>
        <label className="label" htmlFor={`fb-type-${k}`}>Type de retour</label>
        <select id={`fb-type-${k}`} name="type" required defaultValue={value?.type ?? ""} className="field">
          <option value="" disabled>Choisir…</option>
          {Object.entries(FEEDBACK_TYPE_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor={`fb-rating-${k}`}>Satisfaction (1 à 5)</label>
        <select id={`fb-rating-${k}`} name="rating" defaultValue={value?.rating ?? ""} className="field">
          <option value="">Non notée</option>
          {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{"★".repeat(n)} ({n})</option>)}
        </select>
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor={`fb-comment-${k}`}>Commentaire</label>
        <textarea id={`fb-comment-${k}`} name="comment" required rows={2} defaultValue={value?.comment} className="field" />
      </div>
      <div>
        <label className="label" htmlFor={`fb-date-${k}`}>Date</label>
        <input id={`fb-date-${k}`} name="date" type="date" required defaultValue={value?.dateIso ?? today} className="field" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="label" htmlFor={`fb-channel-${k}`}>Canal</label>
          <input id={`fb-channel-${k}`} name="channel" list="fb-channels" defaultValue={value?.channel} className="field" />
        </div>
        <div>
          <label className="label" htmlFor={`fb-author-${k}`}>Auteur</label>
          <input id={`fb-author-${k}`} name="author" defaultValue={value?.author} placeholder="client" className="field" />
        </div>
      </div>
      <datalist id="fb-channels"><option value="WhatsApp" /><option value="Appel" /><option value="En personne" /><option value="E-mail" /></datalist>
      <fieldset className="grid gap-2 rounded-lg bg-surface p-3 sm:col-span-2 sm:grid-cols-2">
        <legend className="px-1 text-sm font-medium">Action décidée <span className="font-normal text-muted">(facultatif)</span></legend>
        <div className="sm:col-span-2">
          <input name="action" aria-label="Action décidée" defaultValue={value?.action} placeholder="ex. corriger le bug de connexion" className="field" />
        </div>
        <input name="actionOwner" aria-label="Responsable" defaultValue={value?.actionOwner} placeholder="Responsable (vous ou un prestataire)" className="field" />
        <input name="actionDueDate" type="date" aria-label="Échéance de l'action" defaultValue={value?.actionDueIso ?? ""} className="field" />
        <select name="actionStatus" aria-label="État de l'action" defaultValue={value?.actionStatus ?? "A_FAIRE"} className="field sm:col-span-2">
          {Object.entries(ACTION_STATUS_LABELS).filter(([v]) => v !== "AUCUNE").map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </fieldset>
      <div className="space-y-2 sm:col-span-2">
        <FormMessage state={state} />
        <SubmitButton className="btn-primary">{value ? "Enregistrer" : "Enregistrer le retour"}</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function FeedbackItem({ f, today, showClient = true }: { f: FeedbackView; today: string; showClient?: boolean }) {
  const [edit, setEdit] = useState(false);
  const problem = PROBLEM_TYPES.includes(f.type);
  return (
    <li className="py-3" data-testid="feedback">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm">
            <span className={`mr-1 rounded px-1.5 py-0.5 text-xs font-medium ${problem ? "bg-red-50 text-neg" : "bg-emerald-50 text-pos"}`}>{FEEDBACK_TYPE_LABELS[f.type]}</span>
            {f.rating !== null && <span className="text-warn" aria-label={`${f.rating} sur 5`}>{"★".repeat(f.rating)}<span className="text-line">{"★".repeat(5 - f.rating)}</span></span>}
          </p>
          <p className="mt-1">« {f.comment} »</p>
          <p className="text-xs text-muted">
            {new Date(`${f.dateIso}T00:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC" })}
            {f.channel && ` · ${f.channel}`}{f.author && ` · ${f.author}`}
            {showClient && <> · <Link className="underline" href={`/clients/${f.client.id}`}>{f.client.name}</Link></>}
            {f.order && <> · <Link className="underline" href={`/commandes/${f.order.id}`}>{f.order.title}</Link></>}
          </p>
          {f.action && (
            <p className="mt-1 text-sm">
              Action : {f.action} — <strong className={f.actionStatus === "FAITE" ? "text-pos" : "text-warn"}>{ACTION_STATUS_LABELS[f.actionStatus]}</strong>
              <span className="text-xs text-muted"> ({f.actionOwner}{f.actionDueIso && `, pour le ${new Date(`${f.actionDueIso}T00:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC" })}`})</span>
            </p>
          )}
        </div>
        <button type="button" className="text-xs text-brand underline" onClick={() => setEdit(!edit)}>{edit ? "Fermer" : "Modifier"}</button>
      </div>
      {edit && <div className="mt-2 rounded-lg border border-line p-3"><FeedbackForm today={today} value={f} /></div>}
    </li>
  );
}
