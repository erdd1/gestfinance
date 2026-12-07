"use client";

import { useActionState, useRef } from "react";
import { goalMoveAction, saveGoalAction } from "@/app/actions/envelopes";
import { ActionForm, FormMessage, SubmitButton, type FormState } from "@/components/form";

type Env = { id: string; name: string };

export function GoalForm({ envelopes, goal }: { envelopes: Env[]; goal?: { id: string; name: string; target: number; targetDate: string; priority: number; envelopeId: string } }) {
  const ref = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(async (p: FormState, fd: FormData) => {
    const r = await saveGoalAction(p, fd);
    if (r?.ok && !goal) ref.current?.reset();
    return r;
  }, undefined);
  const k = goal?.id ?? "new";
  const defaultEnv = goal?.envelopeId ?? envelopes.find((e) => e.name === "Épargne")?.id ?? "";
  return (
    <ActionForm ref={ref} action={action} pending={pending} className="grid gap-3 sm:grid-cols-2">
      {goal && <input type="hidden" name="id" value={goal.id} />}
      <div className="sm:col-span-2">
        <label className="label" htmlFor={`g-name-${k}`}>Objectif</label>
        <input id={`g-name-${k}`} name="name" required defaultValue={goal?.name} placeholder="ex. Nouvel ordinateur" className="field" />
      </div>
      <div>
        <label className="label" htmlFor={`g-target-${k}`}>Montant cible (FCFA)</label>
        <input id={`g-target-${k}`} name="target" inputMode="numeric" required defaultValue={goal?.target} className="field tabular" />
      </div>
      <div>
        <label className="label" htmlFor={`g-date-${k}`}>Date cible <span className="font-normal text-muted">(facultatif)</span></label>
        <input id={`g-date-${k}`} name="targetDate" type="date" defaultValue={goal?.targetDate} className="field" />
      </div>
      <div>
        <label className="label" htmlFor={`g-prio-${k}`}>Priorité</label>
        <select id={`g-prio-${k}`} name="priority" defaultValue={goal?.priority ?? 2} className="field">
          <option value={1}>Haute</option>
          <option value={2}>Normale</option>
          <option value={3}>Basse</option>
        </select>
      </div>
      <div>
        <label className="label" htmlFor={`g-env-${k}`}>Enveloppe</label>
        <select id={`g-env-${k}`} name="envelopeId" required defaultValue={defaultEnv} className="field">
          <option value="" disabled>Choisir…</option>
          {envelopes.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
      </div>
      <div className="sm:col-span-2 space-y-2">
        <FormMessage state={state} />
        <SubmitButton className="btn-primary">{goal ? "Enregistrer" : "Créer l'objectif"}</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function GoalMoveForm({ goalId, today }: { goalId: string; today: string }) {
  const ref = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(async (p: FormState, fd: FormData) => {
    const r = await goalMoveAction(p, fd);
    if (r?.ok) ref.current?.reset();
    return r;
  }, undefined);
  return (
    <ActionForm ref={ref} action={action} pending={pending} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="id" value={goalId} />
      <div>
        <label className="label" htmlFor={`gm-type-${goalId}`}>Action</label>
        <select id={`gm-type-${goalId}`} name="type" className="field py-2">
          <option value="ajouter">Mettre de côté</option>
          <option value="retirer">Retirer</option>
        </select>
      </div>
      <div>
        <label className="label" htmlFor={`gm-amount-${goalId}`}>Montant</label>
        <input id={`gm-amount-${goalId}`} name="amount" inputMode="numeric" required className="field tabular w-36 py-2" />
      </div>
      <input type="hidden" name="date" value={today} />
      <SubmitButton className="btn-secondary py-2">Valider</SubmitButton>
      <div className="w-full"><FormMessage state={state} /></div>
    </ActionForm>
  );
}
