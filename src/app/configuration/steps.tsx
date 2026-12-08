"use client";

import { useActionState } from "react";
import { setOpeningAction } from "@/app/actions/wallet";
import { ActionForm, FormMessage, SubmitButton } from "@/components/form";

/** Seule étape de configuration sur le site : le solde d'ouverture, une fois connecté. */
export function OpeningStep({ today }: { today: string }) {
  const [state, action, pending] = useActionState(setOpeningAction, undefined);
  return (
    <ActionForm action={action} pending={pending} className="space-y-4">
      <h2 className="font-semibold">Solde d&apos;ouverture</h2>
      <input type="hidden" name="redirectTo" value="/" />
      <p className="text-sm text-muted">
        Indiquez l&apos;argent dont vous disposez aujourd&apos;hui (tous moyens confondus : espèces, Mobile Money,
        banque). Ce montant sert de point de départ au Wallet : <strong>ce n&apos;est pas un revenu</strong>.
      </p>
      <div>
        <label className="label" htmlFor="amount">Montant (FCFA)</label>
        <input id="amount" name="amount" inputMode="numeric" required placeholder="0" className="field tabular" />
      </div>
      <div>
        <label className="label" htmlFor="date">Date</label>
        <input id="date" name="date" type="date" defaultValue={today} required className="field" />
      </div>
      <FormMessage state={state} />
      <SubmitButton>Commencer</SubmitButton>
    </ActionForm>
  );
}
