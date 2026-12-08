"use client";

import { useActionState, useState } from "react";
import { deleteProfileAction, saveProfileAction } from "@/app/actions/envelopes";
import { ActionForm, FormMessage, SubmitButton } from "@/components/form";

type Env = { id: string; name: string };
type Rule = { envelopeId: string; mode: "PERCENT" | "FIXED"; value: number };

export function ProfileForm({ envelopes, profile }: { envelopes: Env[]; profile?: { id: string; name: string; isDefault: boolean; rules: Rule[] } }) {
  const [state, action, pending] = useActionState(saveProfileAction, undefined);
  const initial = envelopes.map((e) => {
    const r = profile?.rules.find((x) => x.envelopeId === e.id);
    return { mode: r?.mode ?? "PERCENT", value: r ? String(r.value) : "0" };
  });
  const [rows, setRows] = useState(initial);
  const percentTotal = rows.filter((r) => r.mode === "PERCENT").reduce((s, r) => s + (Number(r.value) || 0), 0);
  const p = profile?.id ?? "new";

  return (
    <ActionForm action={action} pending={pending} className="space-y-3">
      {profile && <input type="hidden" name="id" value={profile.id} />}
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <div>
          <label className="label" htmlFor={`pf-name-${p}`}>Nom du profil</label>
          <input id={`pf-name-${p}`} name="name" required defaultValue={profile?.name} placeholder="ex. Mois difficile" className="field" />
        </div>
        <label className="flex items-center gap-2 pb-3 text-sm">
          <input type="checkbox" name="isDefault" defaultChecked={profile?.isDefault} /> Profil par défaut
        </label>
      </div>
      <p className="text-xs text-muted">
        Les règles s&apos;appliquent de haut en bas, après la réserve pour charges. Un pourcentage porte sur la somme restant après
        cette réserve ; un montant fixe est pris tel quel. Ce qui n&apos;est pas réparti reste en argent non réservé.
      </p>
      <ul className="divide-y divide-line">
        {envelopes.map((e, i) => (
          <li key={e.id} className="grid grid-cols-[1fr_7rem_7rem] items-center gap-2 py-1.5">
            <input type="hidden" name="envelopeId" value={e.id} />
            <span className="text-sm">{e.name}</span>
            <select name="mode" aria-label={`Type de règle pour ${e.name}`} value={rows[i].mode}
              onChange={(ev) => setRows(rows.map((r, j) => (j === i ? { ...r, mode: ev.target.value as Rule["mode"] } : r)))}
              className="field py-1.5 text-sm">
              <option value="PERCENT">%</option>
              <option value="FIXED">FCFA fixe</option>
            </select>
            <input name="value" inputMode="numeric" aria-label={`Valeur pour ${e.name}`} value={rows[i].value}
              onChange={(ev) => setRows(rows.map((r, j) => (j === i ? { ...r, value: ev.target.value } : r)))}
              className="field tabular py-1.5 text-right" />
          </li>
        ))}
      </ul>
      <p className={`text-sm ${percentTotal > 100 ? "text-neg" : "text-muted"}`} data-testid="percent-total">
        Total des pourcentages : <strong>{percentTotal} %</strong>{percentTotal < 100 && " — le reste demeure en argent non réservé"}
      </p>
      <FormMessage state={state} />
      <SubmitButton className="btn-primary">{profile ? "Enregistrer le profil" : "Créer le profil"}</SubmitButton>
    </ActionForm>
  );
}

export function DeleteProfileButton({ id }: { id: string }) {
  const [state, action, pending] = useActionState(deleteProfileAction, undefined);
  return (
    <ActionForm action={action} pending={pending}>
      <input type="hidden" name="id" value={id} />
      <SubmitButton className="text-sm text-neg underline" pendingText="…">Supprimer ce profil</SubmitButton>
      <FormMessage state={state} />
    </ActionForm>
  );
}
