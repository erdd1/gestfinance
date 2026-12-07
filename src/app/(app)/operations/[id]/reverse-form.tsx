"use client";

import { useActionState, useState } from "react";
import { reverseTransactionAction } from "@/app/actions/wallet";
import { ActionForm, FormMessage, SubmitButton } from "@/components/form";

export function ReverseForm({ id, amount }: { id: string; amount: string }) {
  const [state, action, pending] = useActionState(reverseTransactionAction, undefined);
  const [confirmed, setConfirmed] = useState(false);
  return (
    <ActionForm action={action} pending={pending} className="mt-3 space-y-3">
      <input type="hidden" name="id" value={id} />
      <p className="text-sm text-muted">
        Une opération inverse de {amount} sera enregistrée. Le solde sera recalculé ; rien n&apos;est effacé.
      </p>
      <div>
        <label className="label" htmlFor="reason">Motif</label>
        <input id="reason" name="reason" required minLength={3} maxLength={200} className="field" placeholder="ex. saisie en double" />
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-1" />
        Je confirme l&apos;annulation de cette opération.
      </label>
      <FormMessage state={state} />
      {confirmed && <SubmitButton className="btn-danger w-full" pendingText="Annulation…">Annuler l&apos;opération</SubmitButton>}
    </ActionForm>
  );
}
