import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { todayIso } from "@/lib/periods";
import { firstParam, type SearchParams } from "@/lib/period-params";
import { NewOrderForm, type Kind } from "./new-order-form";

export default async function NewOrderPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { userId } = await requireUser();
  const sp = await searchParams;
  const type = firstParam(sp.type);
  const kind: Kind = type === "vente" || type === "commission" ? type : "prestation";

  const [clients, catalog, categories] = await Promise.all([
    prisma.client.findMany({ where: { userId, archived: false }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.catalogItem.findMany({ where: { userId, active: true }, orderBy: { name: "asc" } }),
    prisma.category.findMany({ where: { userId, active: true, code: null }, orderBy: { name: "asc" } }),
  ]);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link href="/commandes" className="text-sm text-brand underline">← Commandes</Link>
      <h1 className="text-xl font-bold">Nouvelle commande</h1>
      <div className="card">
        <NewOrderForm
          clients={clients}
          catalog={catalog.map((c) => ({ id: c.id, name: c.name, activity: c.activity, indicativePrice: c.indicativePrice, stepCount: c.stepTemplate.length }))}
          revenueCategories={categories.filter((c) => c.group === "REVENU_PRO" && c.direction === "IN").map((c) => ({ id: c.id, name: c.name }))}
          expenseCategories={categories.filter((c) => c.direction === "OUT").map((c) => ({ id: c.id, name: c.name }))}
          today={todayIso()}
          initialClientId={firstParam(sp.client)}
          initialKind={kind}
        />
      </div>
    </div>
  );
}
