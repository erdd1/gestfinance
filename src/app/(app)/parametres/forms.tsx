"use client";

import { useActionState, useState } from "react";
import { regenerateBackupCodesAction, setOpeningAction, updateIdleTimeoutAction } from "@/app/actions/wallet";
import { ActionForm, FormMessage, SubmitButton } from "@/components/form";
import { BackupCodesList } from "@/components/backup-codes";

export function OpeningForm({ amount, date }: { amount: number; date: string }) {
  const [state, action, pending] = useActionState(setOpeningAction, undefined);
  const [confirmed, setConfirmed] = useState(false);
  return (
    <ActionForm action={action} pending={pending} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="opening-amount">Montant (FCFA)</label>
          <input id="opening-amount" name="amount" inputMode="numeric" required defaultValue={amount} className="field tabular" />
        </div>
        <div>
          <label className="label" htmlFor="opening-date">Date</label>
          <input id="opening-date" name="date" type="date" required defaultValue={date} className="field" />
        </div>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-1" />
        Je comprends que cette modification change le solde du Wallet et sera journalisée.
      </label>
      <FormMessage state={state} />
      {confirmed && <SubmitButton className="btn-primary">Modifier le solde d&apos;ouverture</SubmitButton>}
    </ActionForm>
  );
}

export function IdleForm({ minutes }: { minutes: number }) {
  const [state, action, pending] = useActionState(updateIdleTimeoutAction, undefined);
  return (
    <ActionForm action={action} pending={pending} className="flex flex-wrap items-end gap-3">
      <div>
        <label className="label" htmlFor="minutes">Déconnexion après inactivité dans le navigateur (minutes)</label>
        <input id="minutes" name="minutes" type="number" min={5} max={240} required defaultValue={minutes} className="field w-32" />
      </div>
      <SubmitButton className="btn-secondary">Enregistrer</SubmitButton>
      <div className="w-full"><FormMessage state={state} /></div>
    </ActionForm>
  );
}

export function BackupCodesForm() {
  const [state, action, pending] = useActionState(regenerateBackupCodesAction, undefined);
  if (state?.codes) {
    return (
      <div className="space-y-2">
        <p className="text-sm font-medium text-pos">Nouveaux codes générés. Notez-les maintenant : ils ne seront plus affichés.</p>
        <BackupCodesList codes={state.codes} />
      </div>
    );
  }
  return (
    <ActionForm action={action} pending={pending} className="flex flex-wrap items-end gap-3">
      <div>
        <label className="label" htmlFor="regen-code">Code Google Authenticator</label>
        <input id="regen-code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required className="field w-40 text-center tracking-widest" />
      </div>
      <SubmitButton className="btn-secondary" pendingText="Vérification…">Générer de nouveaux codes</SubmitButton>
      <div className="w-full"><FormMessage state={state} /></div>
    </ActionForm>
  );
}
