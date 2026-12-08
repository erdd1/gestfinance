"use client";

import { useActionState } from "react";
import { logoutAction, unlockPinAction } from "@/app/actions/auth";
import { ActionForm, FormMessage, SubmitButton } from "@/components/form";

export function UnlockForm() {
  const [state, action, pending] = useActionState(unlockPinAction, undefined);
  return (
    <div className="space-y-4">
      <ActionForm action={action} pending={pending} className="space-y-4">
        <p className="text-sm text-muted">L&apos;application n&apos;a pas été ouverte depuis plus de 12 h. Saisissez votre code PIN.</p>
        <div>
          <label className="label" htmlFor="pin">Code PIN</label>
          <input
            id="pin"
            name="pin"
            type="password"
            inputMode="numeric"
            pattern="[0-9]{4}"
            maxLength={4}
            autoComplete="off"
            autoFocus
            required
            className="field text-center text-2xl tracking-[0.6em]"
          />
        </div>
        <FormMessage state={state} />
        <SubmitButton pendingText="Vérification…">Déverrouiller</SubmitButton>
      </ActionForm>
      <form action={logoutAction}>
        <button type="submit" className="w-full text-center text-sm text-muted underline">
          Code oublié ? Se reconnecter avec le mot de passe
        </button>
      </form>
    </div>
  );
}
