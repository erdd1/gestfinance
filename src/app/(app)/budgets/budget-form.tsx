"use client";

import { useActionState, useRef, useState } from "react";
import { saveBudgetAction } from "@/app/actions/envelopes";
import { ActionForm, FormMessage, SubmitButton, type FormState } from "@/components/form";

type Cat = { id: string; name: string; scope: "PRO" | "PERSO" };
type Budget = {
  id: string;
  name: string;
  scope: "PRO" | "PERSO";
  amount: number;
  categoryIds: string[];
  startDate: string;
  endDate: string;
  alertPercent: number;
  carryOver: boolean;
};

export function BudgetForm({ categories, budget }: { categories: Cat[]; budget?: Budget }) {
  const ref = useRef<HTMLFormElement>(null);
  const [scope, setScope] = useState<"PRO" | "PERSO">(budget?.scope ?? "PRO");
  const [fixed, setFixed] = useState(Boolean(budget?.startDate));
  const [state, action, pending] = useActionState(async (p: FormState, fd: FormData) => {
    const r = await saveBudgetAction(p, fd);
    if (r?.ok && !budget) ref.current?.reset();
    return r;
  }, undefined);
  const k = budget?.id ?? "new";
  return (
    <ActionForm ref={ref} action={action} pending={pending} className="grid gap-3 sm:grid-cols-2">
      {budget && <input type="hidden" name="id" value={budget.id} />}
      <div>
        <label className="label" htmlFor={`b-name-${k}`}>Nom</label>
        <input id={`b-name-${k}`} name="name" required defaultValue={budget?.name} placeholder="ex. Internet et transport" className="field" />
      </div>
      <div>
        <label className="label" htmlFor={`b-scope-${k}`}>Type</label>
        <select id={`b-scope-${k}`} name="scope" value={scope} onChange={(e) => setScope(e.target.value as "PRO" | "PERSO")} className="field">
          <option value="PRO">Professionnel</option>
          <option value="PERSO">Personnel</option>
        </select>
      </div>
      <fieldset className="sm:col-span-2">
        <legend className="label">Catégories suivies</legend>
        <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
          {categories.filter((c) => c.scope === scope).map((c) => (
            <label key={c.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="categoryIds" value={c.id} defaultChecked={budget?.categoryIds.includes(c.id)} /> {c.name}
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label className="label" htmlFor={`b-amount-${k}`}>Plafond (FCFA)</label>
        <input id={`b-amount-${k}`} name="amount" inputMode="numeric" required defaultValue={budget?.amount} className="field tabular" />
      </div>
      <div>
        <label className="label" htmlFor={`b-alert-${k}`}>Alerte à (% consommé)</label>
        <input id={`b-alert-${k}`} name="alertPercent" type="number" min={1} max={100} defaultValue={budget?.alertPercent ?? 80} className="field" />
      </div>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" checked={fixed} onChange={(e) => setFixed(e.target.checked)} /> Période fixe (sinon : budget mensuel, renouvelé chaque mois)
      </label>
      {fixed ? (
        <>
          <div>
            <label className="label" htmlFor={`b-start-${k}`}>Du</label>
            <input id={`b-start-${k}`} name="startDate" type="date" required defaultValue={budget?.startDate} className="field" />
          </div>
          <div>
            <label className="label" htmlFor={`b-end-${k}`}>Au</label>
            <input id={`b-end-${k}`} name="endDate" type="date" required defaultValue={budget?.endDate} className="field" />
          </div>
        </>
      ) : (
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" name="carryOver" defaultChecked={budget?.carryOver} /> Reporter le reste non dépensé du mois précédent
        </label>
      )}
      <div className="sm:col-span-2 space-y-2">
        <FormMessage state={state} />
        <SubmitButton className="btn-primary">{budget ? "Enregistrer" : "Créer le budget"}</SubmitButton>
      </div>
    </ActionForm>
  );
}
