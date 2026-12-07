"use client";

import { useActionState } from "react";
import Link from "next/link";
import { addTransactionAction, correctTransactionAction } from "@/app/actions/wallet";
import { ActionForm, FormMessage, SubmitButton } from "@/components/form";
import { GROUP_LABELS, type Group } from "@/lib/wallet/calc";

type Cat = { id: string; name: string; group: Group };

export function TransactionForm({
  direction,
  categories,
  today,
  correction,
  envelopes = [],
}: {
  direction: "IN" | "OUT";
  categories: Cat[];
  today: string;
  envelopes?: { id: string; name: string; balance: number }[];
  /** Si fourni : formulaire de correction d'une opération existante. */
  correction?: { id: string; amount: number; date: string; categoryId: string; description: string };
}) {
  const [state, action, pending] = useActionState(correction ? correctTransactionAction : addTransactionAction, undefined);

  const byGroup = new Map<Group, Cat[]>();
  for (const c of categories) byGroup.set(c.group, [...(byGroup.get(c.group) ?? []), c]);

  return (
    <ActionForm action={action} pending={pending} className="space-y-4">
      <input type="hidden" name="direction" value={direction} />
      {correction && <input type="hidden" name="id" value={correction.id} />}
      <div>
        <label className="label" htmlFor="amount">Montant (FCFA)</label>
        <input
          id="amount"
          name="amount"
          inputMode="numeric"
          required
          autoFocus
          defaultValue={correction?.amount}
          placeholder="ex. 25 000"
          className="field tabular text-lg"
        />
      </div>
      <div>
        <label className="label" htmlFor="categoryId">Catégorie</label>
        <select id="categoryId" name="categoryId" required className="field" defaultValue={correction?.categoryId ?? ""}>
          <option value="" disabled>Choisir…</option>
          {[...byGroup.entries()].map(([group, cats]) => (
            <optgroup key={group} label={GROUP_LABELS[group]}>
              {cats.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </optgroup>
          ))}
        </select>
        <p className="mt-1 text-xs text-muted">
          Catégorie manquante ? <Link href="/categories" className="text-brand underline">Créez-la ici</Link>.
        </p>
      </div>
      <div>
        <label className="label" htmlFor="date">Date</label>
        <input id="date" name="date" type="date" required defaultValue={correction?.date ?? today} className="field" />
      </div>
      <div>
        <label className="label" htmlFor="description">Description / motif <span className="font-normal text-muted">(facultatif)</span></label>
        <input id="description" name="description" maxLength={300} defaultValue={correction?.description} className="field" />
      </div>
      {!correction && direction === "OUT" && envelopes.length > 0 && (
        <div>
          <label className="label" htmlFor="envelopeId">Payer depuis l&apos;enveloppe <span className="font-normal text-muted">(facultatif)</span></label>
          <select id="envelopeId" name="envelopeId" defaultValue="" className="field">
            <option value="">Argent libre (aucune enveloppe)</option>
            {envelopes.map((e) => (
              <option key={e.id} value={e.id}>{e.name} — {e.balance.toLocaleString("fr-FR")} FCFA</option>
            ))}
          </select>
          <p className="mt-1 text-xs text-muted">L&apos;enveloppe est prélevée au plus de son solde ; le reste éventuel vient de l&apos;argent libre.</p>
        </div>
      )}
      <FormMessage state={state} />
      <SubmitButton>{correction ? "Enregistrer la correction" : direction === "IN" ? "Enregistrer l'entrée" : "Enregistrer la sortie"}</SubmitButton>
    </ActionForm>
  );
}
