"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

export function OperationsFilter({
  sens,
  categorie,
  categories,
}: {
  sens: string;
  categorie: string;
  categories: { id: string; name: string; direction: "IN" | "OUT" }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  function update(key: string, value: string) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === "sens") next.delete("categorie");
    next.delete("ajout");
    router.push(`${pathname}?${next.toString()}`);
  }

  const visible = categories.filter((c) => !sens || (sens === "entrees" ? c.direction === "IN" : c.direction === "OUT"));

  return (
    <div className="flex flex-wrap items-end gap-2">
      <div>
        <label className="label" htmlFor="sens">Type</label>
        <select id="sens" className="field py-2" value={sens} onChange={(e) => update("sens", e.target.value)}>
          <option value="">Toutes</option>
          <option value="entrees">Entrées</option>
          <option value="sorties">Sorties</option>
        </select>
      </div>
      <div>
        <label className="label" htmlFor="categorie">Catégorie</label>
        <select id="categorie" className="field py-2" value={categorie} onChange={(e) => update("categorie", e.target.value)}>
          <option value="">Toutes</option>
          {visible.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </div>
    </div>
  );
}
