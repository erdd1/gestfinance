"use client";

import { useActionState, useState } from "react";
import { createOrderAction } from "@/app/actions/orders";
import { ActionForm, FormMessage, SubmitButton } from "@/components/form";
import { ACTIVITIES, ACTIVITY_LABELS, ORDER_STATUS_LABELS, type Activity } from "@/lib/orders/calc";

type Option = { id: string; name: string };
type CatalogOption = Option & { activity: Activity; indicativePrice: number | null; stepCount: number };
export type Kind = "prestation" | "vente" | "commission";

const KINDS: { value: Kind; label: string; hint: string }[] = [
  { value: "prestation", label: "Prestation", hint: "Site, application, marketing… avec étapes et charges" },
  { value: "vente", label: "Vente directe", hint: "Gadget ou électronique, sans stock" },
  { value: "commission", label: "Commission", hint: "Mise en relation acheteur / vendeur" },
];

export function NewOrderForm({
  clients,
  catalog,
  revenueCategories,
  expenseCategories,
  today,
  initialClientId,
  initialKind,
}: {
  clients: Option[];
  catalog: CatalogOption[];
  revenueCategories: Option[];
  expenseCategories: Option[];
  today: string;
  initialClientId?: string;
  initialKind: Kind;
}) {
  const [state, action, pending] = useActionState(createOrderAction, undefined);
  const [kind, setKind] = useState<Kind>(initialKind);
  const [clientId, setClientId] = useState(initialClientId ?? (clients.length ? "" : "__nouveau"));
  const [catalogId, setCatalogId] = useState("");
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("");
  const [activity, setActivity] = useState<Activity | "">("");

  const defaultRevenue = (name: string) => revenueCategories.find((c) => c.name === name)?.id ?? revenueCategories[0]?.id ?? "";

  function pickCatalog(id: string) {
    setCatalogId(id);
    const item = catalog.find((c) => c.id === id);
    if (item) {
      setTitle(item.name);
      setActivity(item.activity);
      if (item.indicativePrice !== null) setPrice(String(item.indicativePrice));
    }
  }

  return (
    <ActionForm action={action} pending={pending} className="space-y-4">
      <fieldset>
        <legend className="label">Type</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {KINDS.map((k) => (
            <label
              key={k.value}
              className={`cursor-pointer rounded-lg border p-3 text-sm ${kind === k.value ? "border-brand bg-brand/5" : "border-line"}`}
            >
              <input type="radio" name="kind" value={k.value} checked={kind === k.value} onChange={() => setKind(k.value)} className="sr-only" />
              <span className="font-semibold">{k.label}</span>
              <span className="block text-xs text-muted">{k.hint}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <label className="label" htmlFor="clientId">{kind === "commission" ? "Client / contact concerné" : "Client"}</label>
        <select id="clientId" name="clientId" required value={clientId} onChange={(e) => setClientId(e.target.value)} className="field">
          <option value="" disabled>Choisir…</option>
          <option value="__nouveau">+ Nouveau client</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      {clientId === "__nouveau" && (
        <div className="grid gap-3 rounded-lg bg-surface p-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="newClientName">Nom du nouveau client</label>
            <input id="newClientName" name="newClientName" required minLength={2} className="field" />
          </div>
          <div>
            <label className="label" htmlFor="newClientPhone">Téléphone</label>
            <input id="newClientPhone" name="newClientPhone" type="tel" className="field" />
          </div>
        </div>
      )}

      {kind === "prestation" && catalog.length > 0 && (
        <div>
          <label className="label" htmlFor="catalogItemId">Depuis le catalogue <span className="font-normal text-muted">(facultatif)</span></label>
          <select id="catalogItemId" name="catalogItemId" value={catalogId} onChange={(e) => pickCatalog(e.target.value)} className="field">
            <option value="">Prestation ponctuelle (hors catalogue)</option>
            {catalog.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}{c.stepCount ? ` — ${c.stepCount} étapes` : ""}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="title">
            {kind === "vente" ? "Produit vendu" : kind === "commission" ? "Opération concernée" : "Intitulé de la prestation"}
          </label>
          <input id="title" name="title" required minLength={2} value={title} onChange={(e) => setTitle(e.target.value)} className="field"
            placeholder={kind === "vente" ? "ex. Écouteurs Bluetooth" : kind === "commission" ? "ex. Vente d'un terrain" : "ex. Site vitrine"} />
        </div>
        {kind === "prestation" && (
          <div>
            <label className="label" htmlFor="activity">Activité</label>
            <select id="activity" name="activity" required value={activity} onChange={(e) => setActivity(e.target.value as Activity)} className="field">
              <option value="" disabled>Choisir…</option>
              {ACTIVITIES.filter((a) => a !== "VENTE_PRODUIT" && a !== "COMMISSION").map((a) => (
                <option key={a} value={a}>{ACTIVITY_LABELS[a]}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="agreedPrice">
            {kind === "vente" ? "Prix de vente (FCFA)" : kind === "commission" ? "Commission attendue (FCFA)" : "Prix convenu (FCFA)"}
          </label>
          <input id="agreedPrice" name="agreedPrice" inputMode="numeric" required value={price} onChange={(e) => setPrice(e.target.value)} className="field tabular" />
        </div>
        <div>
          <label className="label" htmlFor="orderDate">{kind === "prestation" ? "Date de commande" : "Date"}</label>
          <input id="orderDate" name="orderDate" type="date" required defaultValue={today} className="field" />
        </div>
      </div>

      {kind === "prestation" && (
        <>
          <div>
            <label className="label" htmlFor="description">Description <span className="font-normal text-muted">(facultatif)</span></label>
            <textarea id="description" name="description" rows={2} className="field" />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="label" htmlFor="dueDate">Livraison prévue</label>
              <input id="dueDate" name="dueDate" type="date" className="field" />
            </div>
            <div>
              <label className="label" htmlFor="paymentDueDate">Paiement attendu le</label>
              <input id="paymentDueDate" name="paymentDueDate" type="date" className="field" />
            </div>
            <div>
              <label className="label" htmlFor="status">Statut</label>
              <select id="status" name="status" defaultValue="EN_ATTENTE" className="field">
                {(["DEVIS", "EN_ATTENTE", "EN_COURS"] as const).map((s) => <option key={s} value={s}>{ORDER_STATUS_LABELS[s]}</option>)}
              </select>
            </div>
          </div>
          <p className="text-xs text-muted">Les étapes, les charges prévues et les acomptes se saisissent ensuite sur la fiche de la commande.</p>
        </>
      )}

      {kind === "vente" && (
        <div className="grid gap-3 rounded-lg bg-surface p-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="cost">Coût d&apos;achat payé (FCFA, facultatif)</label>
            <input id="cost" name="cost" inputMode="numeric" className="field tabular" />
          </div>
          <div>
            <label className="label" htmlFor="costCategoryId">Catégorie du coût</label>
            <select id="costCategoryId" name="costCategoryId" defaultValue={expenseCategories.find((c) => c.name === "Matériel")?.id ?? expenseCategories[0]?.id} className="field">
              {expenseCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        </div>
      )}

      {kind !== "prestation" && (
        <div className="grid gap-3 rounded-lg bg-surface p-3 sm:grid-cols-3">
          <div>
            <label className="label" htmlFor="received">Montant reçu maintenant (FCFA)</label>
            <input id="received" name="received" inputMode="numeric" className="field tabular" placeholder="0 si rien reçu" />
          </div>
          <div>
            <label className="label" htmlFor="revenueCategoryId">Catégorie de revenu</label>
            <select id="revenueCategoryId" name="revenueCategoryId" key={kind}
              defaultValue={defaultRevenue(kind === "vente" ? "Vente de gadget" : "Commission de mise en relation")} className="field">
              {revenueCategories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          {kind === "vente" && (
            <div>
              <label className="label" htmlFor="paymentDueDate">Solde attendu le</label>
              <input id="paymentDueDate" name="paymentDueDate" type="date" className="field" />
            </div>
          )}
        </div>
      )}

      <FormMessage state={state} />
      <SubmitButton>
        {kind === "vente" ? "Enregistrer la vente" : kind === "commission" ? "Enregistrer la commission" : "Créer la commande"}
      </SubmitButton>
    </ActionForm>
  );
}
