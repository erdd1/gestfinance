"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

type Opt = { value: string; label: string };

export function OrdersFilter({
  statut,
  activite,
  client,
  clients,
  statuses,
  activities,
}: {
  statut: string;
  activite: string;
  client: string;
  clients: { id: string; name: string }[];
  statuses: Opt[];
  activities: Opt[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  function update(key: string, value: string) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    router.push(`${pathname}?${next.toString()}`);
  }

  return (
    <div className="grid gap-2 sm:grid-cols-3">
      <div>
        <label className="label" htmlFor="statut">Statut</label>
        <select id="statut" className="field py-2" value={statut} onChange={(e) => update("statut", e.target.value)}>
          <option value="OUVERTES">En cours (attente, en cours, pause)</option>
          <option value="TOUTES">Toutes</option>
          {statuses.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="activite">Activité</label>
        <select id="activite" className="field py-2" value={activite} onChange={(e) => update("activite", e.target.value)}>
          <option value="">Toutes</option>
          {activities.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="client">Client</label>
        <select id="client" className="field py-2" value={client} onChange={(e) => update("client", e.target.value)}>
          <option value="">Tous</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
    </div>
  );
}
