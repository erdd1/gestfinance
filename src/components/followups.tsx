"use client";

import { useActionState, useRef, useState } from "react";
import Link from "next/link";
import { cancelFollowUpAction, completeFollowUpAction, createFollowUpAction, updateFollowUpAction } from "@/app/actions/pilotage";
import { ActionForm, FormMessage, SubmitButton, type FormState } from "@/components/form";

export type FollowUpView = {
  id: string;
  dueIso: string;
  doneIso: string | null;
  objective: string;
  notes: string;
  status: string;
  bucket: "EN_RETARD" | "AUJOURDHUI" | "A_VENIR" | "FAITE" | "ANNULEE";
  channel: string;
  result: string;
  nextAction: string;
  client: { id: string; name: string; phone: string; whatsapp: string };
  order: { id: string; title: string } | null;
};

const CHANNELS = ["WhatsApp", "Appel", "SMS", "E-mail", "Rencontre"];

const fmt = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

function whatsappLink(c: FollowUpView["client"]) {
  const raw = (c.whatsapp || c.phone).replace(/\D/g, "");
  if (!raw) return null;
  return `https://wa.me/${raw.length === 9 ? `237${raw}` : raw}`;
}

export function FollowUpItem({ f, today, showClient = true }: { f: FollowUpView; today: string; showClient?: boolean }) {
  const [mode, setMode] = useState<"view" | "done" | "edit">("view");
  const close = (fn: (p: FormState, fd: FormData) => Promise<FormState>) => async (p: FormState, fd: FormData) => {
    const r = await fn(p, fd);
    if (r?.ok) setMode("view");
    return r;
  };
  const [doneState, doneAction, donePending] = useActionState(close(completeFollowUpAction), undefined);
  const [editState, editAction, editPending] = useActionState(close(updateFollowUpAction), undefined);
  const wa = whatsappLink(f.client);
  const color = f.bucket === "EN_RETARD" ? "text-neg" : f.bucket === "AUJOURDHUI" ? "text-warn" : "text-muted";

  return (
    <li className="py-3" data-testid="followup">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className={`font-medium ${f.status !== "A_FAIRE" ? "text-muted" : ""}`}>
            {showClient && <Link href={`/clients/${f.client.id}`} className="hover:underline">{f.client.name}</Link>}
            {showClient && " — "}
            {f.objective}
          </p>
          <p className={`text-xs ${color}`}>
            {f.status === "FAITE"
              ? `Fait le ${fmt(f.doneIso!)}${f.channel ? ` (${f.channel})` : ""} : ${f.result}${f.nextAction ? ` · prochaine action : ${f.nextAction}` : ""}`
              : f.status === "ANNULEE"
                ? "Annulée"
                : `${f.bucket === "EN_RETARD" ? "En retard — prévue le" : f.bucket === "AUJOURDHUI" ? "Aujourd'hui —" : "Prévue le"} ${fmt(f.dueIso)}`}
            {f.order && <> · <Link href={`/commandes/${f.order.id}`} className="underline">{f.order.title}</Link></>}
          </p>
          {f.notes && <p className="text-xs text-muted">{f.notes}</p>}
        </div>
        {f.status === "A_FAIRE" && mode === "view" && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {wa && <a href={wa} target="_blank" rel="noreferrer" className="text-brand underline">WhatsApp</a>}
            <button type="button" className="btn-primary px-3 py-1.5" onClick={() => setMode("done")}>Contact fait</button>
            <button type="button" className="text-brand underline" onClick={() => setMode("edit")}>Modifier</button>
            <form action={cancelFollowUpAction}>
              <input type="hidden" name="id" value={f.id} />
              <button type="submit" className="text-muted underline">Annuler</button>
            </form>
          </div>
        )}
      </div>

      {mode === "done" && (
        <ActionForm action={doneAction} pending={donePending} className="mt-2 grid gap-2 rounded-lg bg-surface p-3 sm:grid-cols-2">
          <input type="hidden" name="id" value={f.id} />
          <div>
            <label className="label" htmlFor={`fd-date-${f.id}`}>Date du contact</label>
            <input id={`fd-date-${f.id}`} name="date" type="date" required defaultValue={today} className="field py-1.5" />
          </div>
          <div>
            <label className="label" htmlFor={`fd-ch-${f.id}`}>Canal</label>
            <select id={`fd-ch-${f.id}`} name="channel" defaultValue="WhatsApp" className="field py-1.5">
              {CHANNELS.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor={`fd-res-${f.id}`}>Résultat</label>
            <input id={`fd-res-${f.id}`} name="result" required className="field py-1.5" placeholder="ex. satisfaite, veut un logo" />
          </div>
          <div>
            <label className="label" htmlFor={`fd-next-${f.id}`}>Prochaine action <span className="font-normal text-muted">(facultatif)</span></label>
            <input id={`fd-next-${f.id}`} name="nextAction" className="field py-1.5" />
          </div>
          <div>
            <label className="label" htmlFor={`fd-nd-${f.id}`}>Relancer le <span className="font-normal text-muted">(facultatif)</span></label>
            <input id={`fd-nd-${f.id}`} name="nextDate" type="date" className="field py-1.5" />
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <SubmitButton className="btn-primary">Enregistrer le contact</SubmitButton>
            <button type="button" className="text-sm underline" onClick={() => setMode("view")}>Fermer</button>
            <FormMessage state={doneState} />
          </div>
        </ActionForm>
      )}

      {mode === "edit" && (
        <ActionForm action={editAction} pending={editPending} className="mt-2 grid gap-2 rounded-lg bg-surface p-3 sm:grid-cols-[1fr_2fr]">
          <input type="hidden" name="id" value={f.id} />
          <div>
            <label className="label" htmlFor={`fe-date-${f.id}`}>Date prévue</label>
            <input id={`fe-date-${f.id}`} name="dueDate" type="date" required defaultValue={f.dueIso} className="field py-1.5" />
          </div>
          <div>
            <label className="label" htmlFor={`fe-obj-${f.id}`}>Objectif</label>
            <input id={`fe-obj-${f.id}`} name="objective" required defaultValue={f.objective} className="field py-1.5" />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor={`fe-notes-${f.id}`}>Message / notes</label>
            <input id={`fe-notes-${f.id}`} name="notes" defaultValue={f.notes} className="field py-1.5" />
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <SubmitButton className="btn-secondary">Enregistrer</SubmitButton>
            <button type="button" className="text-sm underline" onClick={() => setMode("view")}>Fermer</button>
            <FormMessage state={editState} />
          </div>
        </ActionForm>
      )}
    </li>
  );
}

export function NewFollowUpForm({ clients, clientId, orderId, today }: { clients?: { id: string; name: string }[]; clientId?: string; orderId?: string; today: string }) {
  const ref = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(async (p: FormState, fd: FormData) => {
    const r = await createFollowUpAction(p, fd);
    if (r?.ok) ref.current?.reset();
    return r;
  }, undefined);
  const k = orderId ?? clientId ?? "new";
  return (
    <ActionForm ref={ref} action={action} pending={pending} className="grid gap-3 sm:grid-cols-2">
      {orderId && <input type="hidden" name="orderId" value={orderId} />}
      {clientId ? (
        <input type="hidden" name="clientId" value={clientId} />
      ) : (
        <div className="sm:col-span-2">
          <label className="label" htmlFor={`nf-client-${k}`}>Client</label>
          <select id={`nf-client-${k}`} name="clientId" required defaultValue="" className="field">
            <option value="" disabled>Choisir…</option>
            {clients?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      )}
      <div>
        <label className="label" htmlFor={`nf-date-${k}`}>Date prévue</label>
        <input id={`nf-date-${k}`} name="dueDate" type="date" required defaultValue={today} className="field" />
      </div>
      <div>
        <label className="label" htmlFor={`nf-obj-${k}`}>Objectif</label>
        <input id={`nf-obj-${k}`} name="objective" required placeholder="ex. proposer la maintenance" className="field" />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor={`nf-notes-${k}`}>Message / notes <span className="font-normal text-muted">(facultatif)</span></label>
        <input id={`nf-notes-${k}`} name="notes" className="field" />
      </div>
      <div className="space-y-2 sm:col-span-2">
        <FormMessage state={state} />
        <SubmitButton className="btn-secondary">Programmer la relance</SubmitButton>
      </div>
    </ActionForm>
  );
}
