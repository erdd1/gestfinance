"use client";

import { useActionState, useState } from "react";
import { applyAllocationAction } from "@/app/actions/envelopes";
import { ActionForm, FormMessage, SubmitButton } from "@/components/form";
import { formatFCFA, parseAmount } from "@/lib/money";

type Line = { envelopeId: string; name: string; description: string; amount: number; reason: string };

/** Proposition modifiable : le propriétaire ajuste les montants puis valide. Rien n'est appliqué sans validation. */
export function AllocationEditor({
  amount,
  transactionId,
  profileName,
  lines,
  today,
  free,
}: {
  amount: number;
  transactionId: string | null;
  profileName: string;
  lines: Line[];
  today: string;
  free: number;
}) {
  const [state, action, pending] = useActionState(applyAllocationAction, undefined);
  const [values, setValues] = useState(lines.map((l) => String(l.amount)));
  const nums = values.map((v) => (v.trim() === "" ? 0 : (parseAmount(v) ?? (/^0+$/.test(v.trim()) ? 0 : Number.NaN))));
  const total = nums.reduce((s, n) => s + (Number.isNaN(n) ? 0 : n), 0);
  const invalid = nums.some((n) => Number.isNaN(n));
  const over = total > amount;
  const overFree = total > free;

  return (
    <ActionForm action={action} pending={pending} className="space-y-3">
      {transactionId ? <input type="hidden" name="transactionId" value={transactionId} /> : <input type="hidden" name="amount" value={amount} />}
      <input type="hidden" name="profileName" value={profileName} />
      <ul className="divide-y divide-line" data-testid="proposal-lines">
        {lines.map((l, i) => (
          <li key={l.envelopeId} className="grid gap-2 py-2 sm:grid-cols-[1fr_10rem] sm:items-center">
            <div>
              <p className="font-medium">{l.name}</p>
              <p className="text-xs text-muted">{l.description}{l.reason && <span className="text-brand"> · proposé : {l.reason}</span>}</p>
            </div>
            <div>
              <input type="hidden" name="envelopeId" value={l.envelopeId} />
              <input
                name="lineAmount"
                inputMode="numeric"
                aria-label={`Montant pour ${l.name}`}
                value={values[i]}
                onChange={(e) => setValues(values.map((v, j) => (j === i ? e.target.value : v)))}
                className="field tabular text-right"
              />
            </div>
          </li>
        ))}
      </ul>
      <dl className="grid grid-cols-[1fr_auto] gap-y-1 rounded-lg bg-surface p-3 text-sm" data-testid="proposal-totals">
        <dt>Montant à répartir</dt><dd className="tabular text-right">{formatFCFA(amount)}</dd>
        <dt>Total mis de côté</dt><dd className={`tabular text-right font-semibold ${over ? "text-neg" : ""}`}>{formatFCFA(total)}</dd>
        <dt>Reste en argent non réservé</dt><dd className="tabular text-right">{formatFCFA(Math.max(amount - total, 0))}</dd>
      </dl>
      {invalid && <p className="text-sm text-neg">Un montant n&apos;est pas un nombre entier de FCFA.</p>}
      {over && <p className="text-sm text-neg">Vous répartissez plus que le montant reçu.</p>}
      {!over && overFree && <p className="text-sm text-neg">Il n&apos;y a que {formatFCFA(Math.max(free, 0))} d&apos;argent non réservé dans le Wallet.</p>}
      <div>
        <label className="label" htmlFor="alloc-date">Date</label>
        <input id="alloc-date" name="date" type="date" required defaultValue={today} className="field w-48" />
      </div>
      <FormMessage state={state} />
      <SubmitButton className="btn-primary w-full sm:w-auto" pendingText="Application…">
        Accepter cette répartition
      </SubmitButton>
    </ActionForm>
  );
}
