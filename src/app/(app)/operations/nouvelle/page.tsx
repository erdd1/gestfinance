import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { todayIso } from "@/lib/periods";
import { firstParam, type SearchParams } from "@/lib/period-params";
import { TransactionForm } from "../tx-form";
import { listEnvelopes } from "@/lib/envelopes/service";

export default async function NewOperationPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { userId } = await requireUser();
  const direction = firstParam((await searchParams).type) === "sortie" ? "OUT" : "IN";
  const envelopes = direction === "OUT" ? (await listEnvelopes(prisma, userId)).filter((e) => e.balance > 0) : [];
  const categories = await prisma.category.findMany({
    where: { userId, direction, active: true, OR: [{ code: null }, { code: { notIn: ["OUVERTURE", "REMBOURSEMENT_CLIENT"] } }] },
    orderBy: [{ group: "asc" }, { name: "asc" }],
  });

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">{direction === "IN" ? "Nouvelle entrée" : "Nouvelle sortie"}</h1>
        <Link href={`/operations/nouvelle?type=${direction === "IN" ? "sortie" : "entree"}`} className="text-sm text-brand underline">
          Plutôt une {direction === "IN" ? "sortie" : "entrée"} ?
        </Link>
      </div>
      {direction === "OUT" && (
        <p className="text-sm text-muted">
          Distinguez bien une <strong>dépense professionnelle</strong> (liée à l&apos;activité) d&apos;une{" "}
          <strong>dépense personnelle</strong> (retrait pour vos besoins).
        </p>
      )}
      <div className="card">
        <TransactionForm
          direction={direction}
          today={todayIso()}
          envelopes={envelopes.map((e) => ({ id: e.id, name: e.name, balance: e.balance }))}
          categories={categories.map((c) => ({ id: c.id, name: c.name, group: c.group }))}
        />
      </div>
    </div>
  );
}
