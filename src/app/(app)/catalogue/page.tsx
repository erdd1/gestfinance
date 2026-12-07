import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { formatFCFA } from "@/lib/money";
import { ACTIVITY_LABELS } from "@/lib/orders/calc";
import { toggleCatalogItemAction } from "@/app/actions/orders";
import { Badge } from "@/components/badges";
import { CatalogForm } from "./catalog-form";
import { FollowUpDaysForm } from "@/components/follow-up-days-form";

export default async function CataloguePage() {
  const { userId } = await requireUser();
  const items = await prisma.catalogItem.findMany({
    where: { userId },
    include: { _count: { select: { orders: true } } },
    orderBy: [{ active: "desc" }, { activity: "asc" }, { name: "asc" }],
  });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">Catalogue</h1>
        <p className="text-sm text-muted">
          Prestations et produits proposés. Le prix et le coût sont indicatifs : le prix convenu et les charges réelles se
          saisissent dans chaque commande.
        </p>
      </div>

      <details className="card" open={items.length === 0}>
        <summary className="cursor-pointer font-semibold">+ Ajouter une prestation ou un produit</summary>
        <div className="mt-4"><CatalogForm /></div>
      </details>

      <ul className="space-y-3" data-testid="catalog-list">
        {items.map((item) => (
          <li key={item.id} className={`card ${item.active ? "" : "opacity-60"}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-semibold">
                  {item.name} <Badge className="bg-surface text-muted">{ACTIVITY_LABELS[item.activity]}</Badge>
                  {!item.active && <Badge className="ml-1 bg-surface text-muted">Désactivé</Badge>}
                </p>
                {item.description && <p className="text-sm text-muted">{item.description}</p>}
                <p className="mt-1 text-sm">
                  Prix indicatif : <span className="tabular">{item.indicativePrice !== null ? formatFCFA(item.indicativePrice) : "—"}</span>
                  {" · "}Coût estimé : <span className="tabular">{item.estimatedCost !== null ? formatFCFA(item.estimatedCost) : "—"}</span>
                  {" · "}{item._count.orders} commande(s)
                </p>
                {item.followUpDays.length > 0 && <p className="mt-1 text-xs text-muted">Relances : {item.followUpDays.map((d) => `J+${d}`).join(", ")}</p>}
                {item.stepTemplate.length > 0 && (
                  <p className="mt-1 text-xs text-muted">Étapes : {item.stepTemplate.join(" → ")}</p>
                )}
              </div>
              <form action={toggleCatalogItemAction}>
                <input type="hidden" name="id" value={item.id} />
                <input type="hidden" name="active" value={String(!item.active)} />
                <button type="submit" className="text-sm text-brand underline">{item.active ? "Désactiver" : "Réactiver"}</button>
              </form>
            </div>
            <details className="mt-2">
              <summary className="cursor-pointer text-sm text-brand">Modifier</summary>
              <div className="mt-3">
                <div className="mb-3">
                  <FollowUpDaysForm days={item.followUpDays} catalogItemId={item.id} hint="Vide : calendrier par défaut des paramètres." />
                </div>
                <CatalogForm
                  item={{
                    id: item.id,
                    name: item.name,
                    description: item.description,
                    activity: item.activity,
                    indicativePrice: item.indicativePrice,
                    estimatedCost: item.estimatedCost,
                    stepTemplate: item.stepTemplate.join("\n"),
                  }}
                />
              </div>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}
