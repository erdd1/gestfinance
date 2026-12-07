"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { createCategoryAction, renameCategoryAction } from "@/app/actions/wallet";
import { ActionForm, FormMessage, SubmitButton, type FormState } from "@/components/form";
import { GROUP_LABELS, IN_GROUPS, OUT_GROUPS } from "@/lib/wallet/calc";

export function CreateCategoryForm() {
  const [state, action, pending] = useActionState(createCategoryAction, undefined);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);
  return (
    <ActionForm ref={formRef} action={action} pending={pending} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <div>
        <label className="label" htmlFor="new-name">Nom</label>
        <input id="new-name" name="name" required minLength={2} maxLength={60} className="field" />
      </div>
      <div>
        <label className="label" htmlFor="new-group">Groupe</label>
        <select id="new-group" name="group" required defaultValue="" className="field">
          <option value="" disabled>Choisir…</option>
          <optgroup label="Entrées">
            {IN_GROUPS.map((g) => <option key={g} value={g}>{GROUP_LABELS[g]}</option>)}
          </optgroup>
          <optgroup label="Sorties">
            {OUT_GROUPS.map((g) => <option key={g} value={g}>{GROUP_LABELS[g]}</option>)}
          </optgroup>
        </select>
      </div>
      <SubmitButton className="btn-primary">Créer</SubmitButton>
      <div className="sm:col-span-3"><FormMessage state={state} /></div>
    </ActionForm>
  );
}

export function RenameCategory({ id, name }: { id: string; name: string }) {
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState(async (prev: FormState, fd: FormData) => {
    const result = await renameCategoryAction(prev, fd);
    if (result?.ok) setEditing(false);
    return result;
  }, undefined);

  if (!editing) {
    return (
      <button type="button" className="text-left hover:underline" onClick={() => setEditing(true)} title="Renommer">
        {name}
      </button>
    );
  }
  return (
    <ActionForm action={action} pending={pending} className="inline-flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <input name="name" defaultValue={name} required minLength={2} maxLength={60} className="field w-44 py-1" aria-label="Nouveau nom" autoFocus />
      <SubmitButton className="btn-primary px-3 py-1" pendingText="…">OK</SubmitButton>
      <button type="button" className="text-sm text-muted underline" onClick={() => setEditing(false)}>Annuler</button>
      {state?.error && <span className="w-full text-xs text-neg">{state.error}</span>}
    </ActionForm>
  );
}
