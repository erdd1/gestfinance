"use client";

import { useActionState } from "react";
import { createClientAction, updateClientAction } from "@/app/actions/orders";
import { ActionForm, FormMessage, SubmitButton } from "@/components/form";

export type ClientValues = {
  id: string;
  name: string;
  kind: string;
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  firstContactDate: string;
  source: string;
  status: string;
  preferences: string;
  notes: string;
};

export function ClientForm({ client }: { client?: ClientValues }) {
  const [state, action, pending] = useActionState(client ? updateClientAction : createClientAction, undefined);
  return (
    <ActionForm action={action} pending={pending} className="space-y-4">
      {client && <input type="hidden" name="id" value={client.id} />}
      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <div>
          <label className="label" htmlFor="name">Nom / prénom ou nom commercial</label>
          <input id="name" name="name" required minLength={2} maxLength={120} defaultValue={client?.name} className="field" />
        </div>
        <div>
          <label className="label" htmlFor="kind">Type</label>
          <select id="kind" name="kind" defaultValue={client?.kind ?? "PARTICULIER"} className="field">
            <option value="PARTICULIER">Particulier</option>
            <option value="ENTREPRISE">Entreprise / organisation</option>
          </select>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor="phone">Téléphone</label>
          <input id="phone" name="phone" type="tel" defaultValue={client?.phone} className="field" />
        </div>
        <div>
          <label className="label" htmlFor="whatsapp">WhatsApp</label>
          <input id="whatsapp" name="whatsapp" type="tel" defaultValue={client?.whatsapp} className="field" />
        </div>
        <div>
          <label className="label" htmlFor="email">E-mail</label>
          <input id="email" name="email" type="email" defaultValue={client?.email} className="field" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="address">Adresse <span className="font-normal text-muted">(facultatif)</span></label>
        <input id="address" name="address" defaultValue={client?.address} className="field" />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor="firstContactDate">Premier contact</label>
          <input id="firstContactDate" name="firstContactDate" type="date" defaultValue={client?.firstContactDate} className="field" />
        </div>
        <div>
          <label className="label" htmlFor="source">Source d&apos;acquisition</label>
          <input id="source" name="source" list="sources" placeholder="ex. recommandation" defaultValue={client?.source} className="field" />
          <datalist id="sources">
            <option value="Recommandation" />
            <option value="WhatsApp" />
            <option value="Facebook" />
            <option value="Bouche à oreille" />
            <option value="Site web" />
          </datalist>
        </div>
        <div>
          <label className="label" htmlFor="status">Statut</label>
          <select id="status" name="status" defaultValue={client?.status ?? "PROSPECT"} className="field">
            <option value="PROSPECT">Prospect</option>
            <option value="CLIENT">Client</option>
            <option value="INACTIF">Inactif</option>
          </select>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="preferences">Préférences</label>
        <textarea id="preferences" name="preferences" rows={2} defaultValue={client?.preferences} className="field" />
      </div>
      <div>
        <label className="label" htmlFor="notes">Notes</label>
        <textarea id="notes" name="notes" rows={3} defaultValue={client?.notes} className="field" />
      </div>
      <FormMessage state={state} />
      <SubmitButton className="btn-primary">{client ? "Enregistrer la fiche" : "Créer le client"}</SubmitButton>
    </ActionForm>
  );
}
