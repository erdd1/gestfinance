import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { formatFCFA } from "@/lib/money";
import { formatDateFr, todayIso } from "@/lib/periods";
import { fromDbDate } from "@/lib/wallet/service";
import { budgetReport } from "@/lib/envelopes/service";
import { toggleBudgetAction } from "@/app/actions/envelopes";
import { AlertBadge, Badge } from "@/components/badges";
import { BudgetForm } from "./budget-form";

export default async function BudgetsPage() {
  const { userId } = await requireUser();
  const [budgets, categories] = await Promise.all([
    budgetReport(prisma, userId, todayIso(), true),
    prisma.category.findMany({ where: { userId, direction: "OUT", active: true, group: { in: ["DEPENSE_PRO", "AUTRE_SORTIE", "RETRAIT_PERSO"] } }, orderBy: { name: "asc" } }),
  ]);
  const cats = categories.map((c) => ({ id: c.id, name: c.name, scope: (c.group === "RETRAIT_PERSO" ? "PERSO" : "PRO") as "PRO" | "PERSO" }));

  const section = (scope: "PRO" | "PERSO", title: string) => {
    const list = budgets.filter((b) => b.scope === scope);
    return (
      <section className="space-y-3">
        <h2 className="font-semibold">{title}</h2>
        {list.length === 0 ? (
          <p className="card text-sm text-muted">Aucun budget {scope === "PRO" ? "professionnel" : "personnel"}.</p>
        ) : (
          list.map((b) => {
            const color = b.level === "DEPASSE" ? "bg-neg" : b.level === "SEUIL" ? "bg-warn" : "bg-pos";
            return (
              <div key={b.id} className={`card space-y-2 ${b.active ? "" : "opacity-60"}`} data-testid="budget">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">
                      {b.name}{" "}
                      {!b.active && <Badge className="bg-surface text-muted">Désactivé</Badge>}
                      {b.active && b.level === "DEPASSE" && <AlertBadge>Dépassé de {formatFCFA(b.overrun)}</AlertBadge>}
                      {b.active && b.level === "SEUIL" && <Badge className="bg-amber-50 text-warn">Seuil de {b.alertPercent} % atteint</Badge>}
                    </p>
                    <p className="text-xs text-muted">
                      {b.categories.map((c) => c.category.name).join(", ")} ·{" "}
                      {b.startDate && b.endDate ? `du ${formatDateFr(fromDbDate(b.startDate))} au ${formatDateFr(fromDbDate(b.endDate))}` : `mensuel (${b.periodLabel})`}
                      {b.carried > 0 && ` · report ${formatFCFA(b.carried)}`}
                    </p>
                  </div>
                  <p className="tabular text-right text-sm">
                    <strong>{formatFCFA(b.consumed)}</strong> / {formatFCFA(b.available)}
                    <br />
                    <span className={b.remaining < 0 ? "text-neg" : "text-muted"}>
                      {b.remaining >= 0 ? `reste ${formatFCFA(b.remaining)}` : `dépassement ${formatFCFA(b.overrun)}`}
                    </span>
                  </p>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-line" aria-label={`Consommé ${b.percent} %`}>
                  <div className={`h-full ${color}`} style={{ width: `${Math.min(b.percent, 100)}%` }} />
                </div>
                <details>
                  <summary className="cursor-pointer text-xs text-brand">Modifier</summary>
                  <div className="mt-2 space-y-2">
                    <BudgetForm
                      categories={cats}
                      budget={{
                        id: b.id,
                        name: b.name,
                        scope: b.scope,
                        amount: b.amount,
                        categoryIds: b.categories.map((c) => c.categoryId),
                        startDate: b.startDate ? fromDbDate(b.startDate) : "",
                        endDate: b.endDate ? fromDbDate(b.endDate) : "",
                        alertPercent: b.alertPercent,
                        carryOver: b.carryOver,
                      }}
                    />
                    <form action={toggleBudgetAction}>
                      <input type="hidden" name="id" value={b.id} />
                      <input type="hidden" name="active" value={String(!b.active)} />
                      <button type="submit" className="text-xs text-muted underline">{b.active ? "Désactiver ce budget" : "Réactiver ce budget"}</button>
                    </form>
                  </div>
                </details>
              </div>
            );
          })
        )}
      </section>
    );
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-bold">Budgets</h1>
        <p className="text-sm text-muted">Plafonds de dépenses par catégorie. Les budgets professionnels et personnels restent séparés.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {section("PRO", "Budgets professionnels")}
        {section("PERSO", "Budgets personnels")}
      </div>
      <details className="card" open={budgets.length === 0}>
        <summary className="cursor-pointer font-semibold">+ Nouveau budget</summary>
        <div className="mt-3"><BudgetForm categories={cats} /></div>
      </details>
    </div>
  );
}
