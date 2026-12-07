import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { formatFCFA } from "@/lib/money";
import { formatDateFr } from "@/lib/periods";
import { fromDbDate } from "@/lib/wallet/service";
import { envelopeHistory, listEnvelopes } from "@/lib/envelopes/service";
import { EditEnvelopeForm } from "../forms";

const KIND_LABEL: Record<string, string> = {
  REPARTITION: "Répartition",
  AFFECTATION: "Affectation",
  LIBERATION: "Libération",
  PRELEVEMENT: "Prélèvement (dépense)",
  TRANSFERT: "Transfert",
  ANNULATION: "Annulation",
};

export default async function EnvelopePage({ params }: { params: Promise<{ id: string }> }) {
  const { userId } = await requireUser();
  const { id } = await params;
  const env = (await listEnvelopes(prisma, userId, true)).find((e) => e.id === id);
  if (!env) notFound();
  const history = await envelopeHistory(prisma, userId, id);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/enveloppes" className="text-sm text-brand underline">← Enveloppes</Link>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">{env.name}</h1>
          <p className="text-sm text-muted">{env.description}</p>
        </div>
        <p className="tabular text-2xl font-bold" data-testid="envelope-balance">{formatFCFA(env.balance)}</p>
      </div>

      <section className="card">
        <h2 className="mb-2 font-semibold">Historique des affectations et prélèvements</h2>
        {history.length === 0 ? (
          <p className="text-sm text-muted">Aucun mouvement.</p>
        ) : (
          <ul className="divide-y divide-line text-sm" data-testid="envelope-history">
            {history.map((m) => (
              <li key={m.id} className="flex items-start justify-between gap-3 py-2">
                <div className={m.reversedBy ? "text-muted line-through" : ""}>
                  <p>{KIND_LABEL[m.kind]} · {formatDateFr(fromDbDate(m.date))}</p>
                  <p className="text-xs text-muted">
                    {m.description}
                    {m.order && <> · <Link className="underline" href={`/commandes/${m.order.id}`}>{m.order.title}</Link></>}
                    {m.goal && ` · objectif ${m.goal.name}`}
                    {m.transaction && <> · <Link className="underline" href={`/operations/${m.transaction.id}`}>opération</Link></>}
                  </p>
                </div>
                <span className={`tabular shrink-0 font-medium ${m.amount >= 0 ? "text-pos" : "text-neg"}`}>
                  {m.amount >= 0 ? "+" : "−"}{formatFCFA(Math.abs(m.amount))}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <details className="card">
        <summary className="cursor-pointer font-semibold">Modifier l&apos;enveloppe</summary>
        <div className="mt-3">
          <EditEnvelopeForm env={{ id: env.id, name: env.name, description: env.description, alertThreshold: env.alertThreshold, active: env.active }} />
        </div>
      </details>
    </div>
  );
}
