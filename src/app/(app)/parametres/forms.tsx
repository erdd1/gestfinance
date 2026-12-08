"use client";

import { useActionState, useState } from "react";
import { disablePinAction, regenerateBackupCodesAction, setOpeningAction, setPinAction, updateIdleTimeoutAction } from "@/app/actions/wallet";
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

function GaCodeField({ id }: { id: string }) {
  return (
    <div>
      <label className="label" htmlFor={id}>Code Google Authenticator</label>
      <input id={id} name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required className="field w-40 tabular" />
    </div>
  );
}

function PinField({ id, name, label }: { id: string; name: string; label: string }) {
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      <input
        id={id}
        name={name}
        type="password"
        inputMode="numeric"
        pattern="[0-9]{4}"
        maxLength={4}
        autoComplete="off"
        required
        className="field w-28 text-center text-xl tracking-[0.5em]"
      />
    </div>
  );
}

export function PinSettings({ enabled }: { enabled: boolean }) {
  const [setState, setAction, setPending] = useActionState(setPinAction, undefined);
  const [offState, offAction, offPending] = useActionState(disablePinAction, undefined);
  const [open, setOpen] = useState(false);
  const showSetForm = !enabled || open;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">
        Pour l&apos;application ouverte depuis l&apos;icône de l&apos;écran d&apos;accueil : après <strong>12 h d&apos;affilée</strong> sans
        l&apos;ouvrir, elle demande ce code à 4 chiffres. Après 5 codes faux, il faut se reconnecter (mot de passe et Google
        Authenticator).
      </p>
      <p className="text-sm">
        État : <strong data-testid="pin-status" className={enabled ? "text-pos" : "text-muted"}>{enabled ? "activé" : "désactivé"}</strong>
      </p>
      {enabled && !open && (
        <button type="button" className="btn-secondary" onClick={() => setOpen(true)}>Changer le code PIN</button>
      )}
      {showSetForm && (
        <ActionForm action={setAction} pending={setPending} className="flex flex-wrap items-end gap-3">
          <PinField id="pin" name="pin" label={enabled ? "Nouveau code PIN" : "Code PIN (4 chiffres)"} />
          <PinField id="pin-confirm" name="confirm" label="Confirmer" />
          <GaCodeField id="pin-ga" />
          <SubmitButton className="btn-primary">{enabled ? "Changer" : "Activer le code PIN"}</SubmitButton>
          <div className="w-full"><FormMessage state={setState} /></div>
        </ActionForm>
      )}
      {enabled && (
        <ActionForm action={offAction} pending={offPending} className="flex flex-wrap items-end gap-3 border-t border-line pt-3">
          <GaCodeField id="pin-off-ga" />
          <SubmitButton className="btn-secondary">Désactiver le code PIN</SubmitButton>
          <div className="w-full"><FormMessage state={offState} /></div>
        </ActionForm>
      )}
    </div>
  );
}
