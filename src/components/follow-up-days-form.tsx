"use client";

import { useActionState } from "react";
import { followUpDaysAction } from "@/app/actions/pilotage";
import { ActionForm, FormMessage, SubmitButton } from "@/components/form";

/** Calendrier de relances : par défaut (paramètres) ou propre à une prestation du catalogue. */
export function FollowUpDaysForm({ days, catalogItemId, hint }: { days: number[]; catalogItemId?: string; hint?: string }) {
  const [state, action, pending] = useActionState(followUpDaysAction, undefined);
  const id = `fud-${catalogItemId ?? "default"}`;
  return (
    <ActionForm action={action} pending={pending} className="flex flex-wrap items-end gap-2">
      {catalogItemId && <input type="hidden" name="catalogItemId" value={catalogItemId} />}
      <div>
        <label className="label" htmlFor={id}>Relances après livraison (jours)</label>
        <input id={id} name="days" defaultValue={days.join(", ")} placeholder={catalogItemId ? "vide = calendrier par défaut" : "2, 7, 30, 60"} className="field w-56" />
        {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
      </div>
      <SubmitButton className="btn-secondary">Enregistrer</SubmitButton>
      <div className="w-full"><FormMessage state={state} /></div>
    </ActionForm>
  );
}
