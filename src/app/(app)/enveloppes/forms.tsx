"use client";

import { useActionState, useRef, useState } from "react";
import { cancelAllocationAction, createEnvelopeAction, envelopeMoveAction, updateEnvelopeAction } from "@/app/actions/envelopes";
import { ActionForm, FormMessage, SubmitButton, type FormState } from "@/components/form";

type Env = { id: string; name: string; balance: number };

export function MoveForm({ envelopes, today, free }: { envelopes: Env[]; today: string; free: number }) {
  const ref = useRef<HTMLFormElement>(null);
  const [type, setType] = useState("affecter");
  const [state, action, pending] = useActionState(async (p: FormState, fd: FormData) => {
    const r = await envelopeMoveAction(p, fd);
    if (r?.ok) ref.current?.reset();
    return r;
  }, undefined);
  return (
    <ActionForm ref={ref} action={action} pending={pending} className="grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <label className="label" htmlFor="mv-type">Opération</label>
        <select id="mv-type" name="type" value={type} onChange={(e) => setType(e.target.value)} className="field">
          <option value="affecter">Affecter de l&apos;argent libre à une enveloppe</option>
          <option value="liberer">Rendre de l&apos;argent d&apos;une enveloppe à l&apos;argent libre</option>
          <option value="transferer">Transférer entre deux enveloppes</option>
        </select>
      </div>
      <div>
        <label className="label" htmlFor="mv-env">{type === "transferer" ? "Depuis" : "Enveloppe"}</label>
        <select id="mv-env" name="envelopeId" required defaultValue="" className="field">
          <option value="" disabled>Choisir…</option>
          {envelopes.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
      </div>
      {type === "transferer" ? (
        <div>
          <label className="label" htmlFor="mv-to">Vers</label>
          <select id="mv-to" name="toId" required defaultValue="" className="field">
            <option value="" disabled>Choisir…</option>
            {envelopes.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>
        </div>
      ) : (
        <div>
          <label className="label" htmlFor="mv-amount">Montant (FCFA)</label>
          <input id="mv-amount" name="amount" inputMode="numeric" required className="field tabular"
            placeholder={type === "affecter" ? `libre : ${free}` : ""} />
        </div>
      )}
      {type === "transferer" && (
        <div>
          <label className="label" htmlFor="mv-amount2">Montant (FCFA)</label>
          <input id="mv-amount2" name="amount" inputMode="numeric" required className="field tabular" />
        </div>
      )}
      <div>
        <label className="label" htmlFor="mv-date">Date</label>
        <input id="mv-date" name="date" type="date" required defaultValue={today} className="field" />
      </div>
      <div className={type === "transferer" ? "" : "sm:col-span-2"}>
        <label className="label" htmlFor="mv-desc">Note <span className="font-normal text-muted">(facultatif)</span></label>
        <input id="mv-desc" name="description" className="field" />
      </div>
      <div className="sm:col-span-2 space-y-2">
        <FormMessage state={state} />
        <SubmitButton className="btn-primary">Valider</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function CreateEnvelopeForm() {
  const ref = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(async (p: FormState, fd: FormData) => {
    const r = await createEnvelopeAction(p, fd);
    if (r?.ok) ref.current?.reset();
    return r;
  }, undefined);
  return (
    <ActionForm ref={ref} action={action} pending={pending} className="grid gap-3 sm:grid-cols-[1fr_2fr]">
      <div>
        <label className="label" htmlFor="ne-name">Nom</label>
        <input id="ne-name" name="name" required minLength={2} className="field" />
      </div>
      <div>
        <label className="label" htmlFor="ne-desc">À quoi sert-elle ?</label>
        <input id="ne-desc" name="description" className="field" />
      </div>
      <div className="sm:col-span-2 space-y-2">
        <FormMessage state={state} />
        <SubmitButton className="btn-secondary">Créer l&apos;enveloppe</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function EditEnvelopeForm({ env }: { env: { id: string; name: string; description: string; alertThreshold: number | null; active: boolean } }) {
  const [state, action, pending] = useActionState(updateEnvelopeAction, undefined);
  return (
    <ActionForm action={action} pending={pending} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="id" value={env.id} />
      <div>
        <label className="label" htmlFor={`ee-name-${env.id}`}>Nom</label>
        <input id={`ee-name-${env.id}`} name="name" required defaultValue={env.name} className="field" />
      </div>
      <div>
        <label className="label" htmlFor={`ee-thr-${env.id}`}>Seuil d&apos;alerte (FCFA, facultatif)</label>
        <input id={`ee-thr-${env.id}`} name="alertThreshold" inputMode="numeric" defaultValue={env.alertThreshold ?? ""} className="field tabular" />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor={`ee-desc-${env.id}`}>Description</label>
        <input id={`ee-desc-${env.id}`} name="description" defaultValue={env.description} className="field" />
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="active" value="false" defaultChecked={!env.active} /> Désactiver (enveloppe vide uniquement)
      </label>
      <div className="sm:col-span-2 space-y-2">
        <FormMessage state={state} />
        <SubmitButton className="btn-secondary">Enregistrer</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function CancelAllocationButton({ id }: { id: string }) {
  const [state, action, pending] = useActionState(cancelAllocationAction, undefined);
  const [confirm, setConfirm] = useState(false);
  if (!confirm) return <button type="button" className="text-xs text-neg underline" onClick={() => setConfirm(true)}>Annuler</button>;
  return (
    <ActionForm action={action} pending={pending} className="inline-flex items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <span className="text-xs">Retirer ces montants des enveloppes ?</span>
      <SubmitButton className="text-xs font-semibold text-neg underline" pendingText="…">Oui</SubmitButton>
      <button type="button" className="text-xs underline" onClick={() => setConfirm(false)}>Non</button>
      {state?.error && <span className="text-xs text-neg">{state.error}</span>}
    </ActionForm>
  );
}
