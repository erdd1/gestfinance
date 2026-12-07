"use client";

import { useActionState } from "react";
import { saveCatalogItemAction } from "@/app/actions/orders";
import { ActionForm, FormMessage, SubmitButton } from "@/components/form";
import { ACTIVITIES, ACTIVITY_LABELS } from "@/lib/orders/calc";

type Item = {
  id: string;
  name: string;
  description: string;
  activity: string;
  indicativePrice: number | null;
  estimatedCost: number | null;
  stepTemplate: string;
};

export function CatalogForm({ item }: { item?: Item }) {
  const [state, action, pending] = useActionState(saveCatalogItemAction, undefined);
  const p = item?.id ?? "new";
  return (
    <ActionForm action={action} pending={pending} className="space-y-3">
      {item && <input type="hidden" name="id" value={item.id} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`${p}-name`}>Nom</label>
          <input id={`${p}-name`} name="name" required minLength={2} defaultValue={item?.name} className="field" />
        </div>
        <div>
          <label className="label" htmlFor={`${p}-activity`}>Activité</label>
          <select id={`${p}-activity`} name="activity" required defaultValue={item?.activity ?? ""} className="field">
            <option value="" disabled>Choisir…</option>
            {ACTIVITIES.map((a) => <option key={a} value={a}>{ACTIVITY_LABELS[a]}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label className="label" htmlFor={`${p}-description`}>Description</label>
        <input id={`${p}-description`} name="description" defaultValue={item?.description} className="field" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={`${p}-price`}>Prix indicatif (FCFA, facultatif)</label>
          <input id={`${p}-price`} name="indicativePrice" inputMode="numeric" defaultValue={item?.indicativePrice ?? ""} className="field tabular" />
        </div>
        <div>
          <label className="label" htmlFor={`${p}-cost`}>Coût estimé de réalisation (facultatif)</label>
          <input id={`${p}-cost`} name="estimatedCost" inputMode="numeric" defaultValue={item?.estimatedCost ?? ""} className="field tabular" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor={`${p}-steps`}>Modèle d&apos;étapes <span className="font-normal text-muted">(une étape par ligne)</span></label>
        <textarea id={`${p}-steps`} name="stepTemplate" rows={4} defaultValue={item?.stepTemplate} placeholder={"Cahier des charges\nMaquettes\nDéveloppement\nMise en ligne"} className="field" />
      </div>
      <FormMessage state={state} />
      <SubmitButton className="btn-primary">{item ? "Enregistrer" : "Ajouter au catalogue"}</SubmitButton>
    </ActionForm>
  );
}
