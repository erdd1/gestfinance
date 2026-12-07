import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { formatFCFA } from "@/lib/money";
import { formatDateFr, todayIso } from "@/lib/periods";
import { GROUP_LABELS } from "@/lib/wallet/calc";
import { fromDbDate } from "@/lib/wallet/service";
import { TransactionForm } from "../tx-form";
import { ReverseForm } from "./reverse-form";

const dateTime = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Douala" });

export default async function OperationPage({ params }: { params: Promise<{ id: string }> }) {
  const { userId } = await requireUser();
  const { id } = await params;
  const tx = await prisma.transaction.findFirst({
    where: { id, userId },
    include: {
      category: true,
      reversedBy: true,
      reverses: { select: { id: true } },
      order: { select: { id: true, title: true } },
      orderCharge: { select: { label: true, order: { select: { id: true, title: true } } } },
      replaces: { select: { id: true } },
      replacedBy: { select: { id: true } },
    },
  });
  if (!tx) notFound();

  const editable = tx.kind === "NORMAL" && !tx.reversedBy;
  // Une opération rattachée à une commande garde sa catégorie : seuls montant, date et note se corrigent.
  const linked = Boolean(tx.orderId || tx.orderChargeId);
  const categories = !editable
    ? []
    : linked
      ? [tx.category]
      : await prisma.category.findMany({
          where: { userId, direction: tx.direction, active: true, OR: [{ code: null }, { code: { notIn: ["OUVERTURE", "REMBOURSEMENT_CLIENT"] } }] },
          orderBy: [{ group: "asc" }, { name: "asc" }],
        });

  return (
    <div className="mx-auto max-w-lg space-y-4">
      <Link href="/operations" className="text-sm text-brand underline">← Opérations</Link>

      <div className="card space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm text-muted">
              {tx.kind === "OPENING" ? "Solde d'ouverture" : tx.kind === "REVERSAL" ? "Annulation" : tx.direction === "IN" ? "Entrée" : "Sortie"}
            </p>
            <h1 className="text-lg font-bold">{tx.category.name}</h1>
            <p className="text-xs text-muted">{GROUP_LABELS[tx.category.group]}</p>
          </div>
          <p className={`tabular text-2xl font-bold ${tx.direction === "IN" ? "text-pos" : "text-neg"}`} data-testid="tx-amount">
            {tx.direction === "IN" ? "+" : "−"}
            {formatFCFA(tx.amount)}
          </p>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted">Date</dt>
          <dd>{formatDateFr(fromDbDate(tx.date))}</dd>
          <dt className="text-muted">Description</dt>
          <dd>{tx.description || "—"}</dd>
          <dt className="text-muted">Enregistrée le</dt>
          <dd>{dateTime.format(tx.createdAt)}</dd>
        </dl>

        {(tx.order || tx.orderCharge) && (
          <p className="rounded-lg bg-surface px-3 py-2 text-sm" data-testid="tx-order-link">
            {tx.order ? "Rattachée à la commande " : `Charge « ${tx.orderCharge!.label} » de la commande `}
            <Link href={`/commandes/${(tx.order ?? tx.orderCharge!.order).id}`} className="text-brand underline">
              {(tx.order ?? tx.orderCharge!.order).title}
            </Link>
          </p>
        )}
        {tx.reversedBy && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-warn" data-testid="tx-reversed">
            Opération annulée le {dateTime.format(tx.reversedBy.createdAt)}.{" "}
            {tx.replacedBy.length > 0 ? (
              <Link href={`/operations/${tx.replacedBy[0].id}`} className="underline">Voir l&apos;opération corrigée</Link>
            ) : (
              <Link href={`/operations/${tx.reversedBy.id}`} className="underline">Voir l&apos;annulation</Link>
            )}
          </p>
        )}
        {tx.reverses && (
          <p className="rounded-lg bg-surface px-3 py-2 text-sm">
            Annule <Link href={`/operations/${tx.reverses.id}`} className="text-brand underline">cette opération</Link>.
          </p>
        )}
        {tx.replaces && (
          <p className="rounded-lg bg-surface px-3 py-2 text-sm">
            Corrige <Link href={`/operations/${tx.replaces.id}`} className="text-brand underline">une opération précédente</Link>.
          </p>
        )}
      </div>

      {editable && (
        <>
          <details className="card">
            <summary className="cursor-pointer font-semibold">Corriger cette opération</summary>
            <p className="my-3 text-sm text-muted">
              L&apos;opération d&apos;origine sera annulée puis remplacée. Les deux restent visibles dans l&apos;historique.
            </p>
            <TransactionForm
              direction={tx.direction}
              today={todayIso()}
              categories={categories.map((c) => ({ id: c.id, name: c.name, group: c.group }))}
              correction={{
                id: tx.id,
                amount: tx.amount,
                date: fromDbDate(tx.date),
                categoryId: tx.categoryId,
                description: tx.description,
              }}
            />
          </details>
          <details className="card">
            <summary className="cursor-pointer font-semibold text-neg">Annuler cette opération</summary>
            <ReverseForm id={tx.id} amount={formatFCFA(tx.amount)} />
          </details>
        </>
      )}
    </div>
  );
}
