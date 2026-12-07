"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { PeriodKind } from "@/lib/periods";

export function PeriodFilter({ kind, from, to, refDate }: { kind: PeriodKind; from: string; to: string; refDate: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  function update(changes: Record<string, string>) {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(changes)) next.set(k, v);
    next.delete("ajout");
    router.push(`${pathname}?${next.toString()}`);
  }

  return (
    <div className="flex flex-wrap items-end gap-2">
      <div>
        <label className="label" htmlFor="periode">Période</label>
        <select
          id="periode"
          className="field py-2"
          value={kind}
          onChange={(e) => update({ periode: e.target.value })}
        >
          <option value="mois">Mois</option>
          <option value="trimestre">Trimestre</option>
          <option value="annee">Année</option>
          <option value="perso">Personnalisée</option>
        </select>
      </div>
      {kind === "perso" ? (
        <>
          <div>
            <label className="label" htmlFor="du">Du</label>
            <input id="du" type="date" className="field py-2" defaultValue={from} onChange={(e) => e.target.value && update({ du: e.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor="au">Au</label>
            <input id="au" type="date" className="field py-2" defaultValue={to} onChange={(e) => e.target.value && update({ au: e.target.value })} />
          </div>
        </>
      ) : (
        <div>
          <label className="label" htmlFor="ref">Contenant le</label>
          <input id="ref" type="date" className="field py-2" defaultValue={refDate} onChange={(e) => e.target.value && update({ ref: e.target.value })} />
        </div>
      )}
    </div>
  );
}
