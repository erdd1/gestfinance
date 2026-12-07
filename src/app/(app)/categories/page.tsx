import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { GROUP_LABELS, IN_GROUPS, OUT_GROUPS, type Group } from "@/lib/wallet/calc";
import { toggleCategoryAction } from "@/app/actions/wallet";
import { CreateCategoryForm, RenameCategory } from "./forms";

export default async function CategoriesPage() {
  const { userId } = await requireUser();
  const categories = await prisma.category.findMany({
    where: { userId, OR: [{ code: null }, { code: { not: "OUVERTURE" } }] },
    include: { _count: { select: { transactions: true } } },
    orderBy: { name: "asc" },
  });

  const section = (title: string, groups: Group[]) => (
    <section className="card">
      <h2 className="mb-2 font-semibold">{title}</h2>
      {groups.map((g) => {
        const cats = categories.filter((c) => c.group === g);
        return (
          <div key={g} className="py-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{GROUP_LABELS[g]}</h3>
            <ul className="mt-1 divide-y divide-line">
              {cats.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 py-2" data-testid="category-row">
                  <div className={c.active ? "" : "text-muted"}>
                    {c.isSystem ? (
                      <span>{c.name}</span>
                    ) : (
                      <RenameCategory id={c.id} name={c.name} />
                    )}
                    <span className="ml-2 text-xs text-muted">
                      {c._count.transactions} opération(s){c.isSystem && " · système"}{!c.active && " · désactivée"}
                    </span>
                  </div>
                  {!c.isSystem && (
                    <form action={toggleCategoryAction}>
                      <input type="hidden" name="id" value={c.id} />
                      <input type="hidden" name="active" value={String(!c.active)} />
                      <button type="submit" className="text-sm text-brand underline">
                        {c.active ? "Désactiver" : "Réactiver"}
                      </button>
                    </form>
                  )}
                </li>
              ))}
              {cats.length === 0 && <li className="py-2 text-sm text-muted">Aucune catégorie.</li>}
            </ul>
          </div>
        );
      })}
    </section>
  );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">Catégories</h1>
        <p className="text-sm text-muted">
          Le groupe détermine dans quel total la catégorie apparaît. Une catégorie désactivée reste dans l&apos;historique
          mais n&apos;est plus proposée à la saisie.
        </p>
      </div>
      <div className="card">
        <h2 className="mb-3 font-semibold">Nouvelle catégorie</h2>
        <CreateCategoryForm />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {section("Entrées", IN_GROUPS)}
        {section("Sorties", OUT_GROUPS)}
      </div>
    </div>
  );
}
