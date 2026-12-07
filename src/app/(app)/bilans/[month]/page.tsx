import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { formatFCFA, percentChange } from "@/lib/money";
import { formatDateFr, todayIso } from "@/lib/periods";
import { GROUP_LABELS, IN_GROUPS, OUT_GROUPS } from "@/lib/wallet/calc";
import { buildMonthlyReport, getMonthlyReport, type MonthlyReportData } from "@/lib/pilotage/report";

function Delta({ cur, prev, invert = false }: { cur: number; prev: number; invert?: boolean }) {
  const diff = cur - prev;
  if (diff === 0) return <span className="text-xs text-muted">=</span>;
  const pct = percentChange(cur, prev);
  const good = invert ? diff < 0 : diff > 0;
  return <span className={`text-xs ${good ? "text-pos" : "text-neg"}`}>{diff > 0 ? "▲" : "▼"} {formatFCFA(Math.abs(diff))}{pct !== null && ` (${pct > 0 ? "+" : ""}${pct} %)`}</span>;
}

export default async function BilanPage({ params }: { params: Promise<{ month: string }> }) {
  const { userId } = await requireUser();
  const { month } = await params;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) notFound();
  const today = todayIso();
  const stored = await getMonthlyReport(prisma, userId, month);
  const provisional = !stored;
  // Pas de bilan pour un mois futur.
  if (!stored && month > today.slice(0, 7)) notFound();
  const d: MonthlyReportData = stored?.data ?? (await buildMonthlyReport(prisma, userId, month, today));
  const c = d.current, p = d.previous;

  return (
    <div className="mx-auto max-w-4xl space-y-4" data-testid="report">
      <Link href="/bilans" className="text-sm text-brand underline">← Bilans</Link>
      <div>
        <h1 className="text-xl font-bold first-letter:uppercase">Bilan — {d.label}</h1>
        <p className="text-sm text-muted">
          {provisional ? "Provisoire : calculé à la volée." : `Généré le ${formatDateFr(d.generatedOn)}.`} Comparaison avec le mois précédent.
        </p>
      </div>

      <section className="grid gap-3 md:grid-cols-2">
        <div className="card border-emerald-200 bg-emerald-50/50" data-testid="report-positives">
          <h2 className="mb-1 font-semibold text-pos">Points positifs</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm">{d.positives.map((t) => <li key={t}>{t}</li>)}</ul>
        </div>
        <div className="card border-amber-200 bg-amber-50/50" data-testid="report-risks">
          <h2 className="mb-1 font-semibold text-warn">À surveiller</h2>
          <ul className="list-disc space-y-1 pl-5 text-sm">{d.risks.map((t) => <li key={t}>{t}</li>)}</ul>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="card"><p className="text-sm text-muted">Résultat estimé du business</p><p className={`tabular text-2xl font-semibold ${c.businessResult < 0 ? "text-neg" : "text-pos"}`}>{formatFCFA(c.businessResult)}</p><Delta cur={c.businessResult} prev={p.businessResult} /></div>
        <div className="card"><p className="text-sm text-muted">Total des entrées</p><p className="tabular text-2xl font-semibold">{formatFCFA(c.totalIn)}</p><Delta cur={c.totalIn} prev={p.totalIn} /></div>
        <div className="card"><p className="text-sm text-muted">Total des sorties</p><p className="tabular text-2xl font-semibold">{formatFCFA(c.totalOut)}</p><Delta cur={c.totalOut} prev={p.totalOut} invert /></div>
      </section>

      <section className="grid gap-3 md:grid-cols-2">
        {[["Entrées", IN_GROUPS, false], ["Sorties", OUT_GROUPS, true]].map(([title, groups, invert]) => (
          <div key={title as string} className="card">
            <h2 className="mb-2 font-semibold">{title as string}</h2>
            <dl className="divide-y divide-line text-sm">
              {(groups as typeof IN_GROUPS).map((g) => (
                <div key={g} className="flex justify-between gap-2 py-1.5">
                  <dt>{GROUP_LABELS[g]}</dt>
                  <dd className="text-right"><span className="tabular">{formatFCFA(c.totals[g])}</span><br /><Delta cur={c.totals[g]} prev={p.totals[g]} invert={invert as boolean} /></dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </section>

      <section className="card">
        <h2 className="mb-2 font-semibold">Revenus du business par activité</h2>
        {d.byActivity.length === 0 ? <p className="text-sm text-muted">Aucun revenu du business ce mois-ci.</p> : (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-muted"><th className="py-1 font-medium">Activité</th><th className="py-1 text-right font-medium">Revenus</th><th className="py-1 text-right font-medium">Charges directes</th><th className="py-1 text-right font-medium">Marge</th></tr></thead>
            <tbody className="divide-y divide-line">
              {d.byActivity.map((a) => (
                <tr key={a.label}><td className="py-1.5">{a.label}</td><td className="tabular text-right">{formatFCFA(a.revenue)}</td><td className="tabular text-right">{formatFCFA(a.directCosts)}</td><td className="tabular text-right font-medium">{formatFCFA(a.margin)}</td></tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="mt-2 text-xs text-muted">Salaire (revenu personnel, hors business) : {formatFCFA(c.totals.SALAIRE)}. Charges directes des commandes : {formatFCFA(d.directCosts)}.</p>
      </section>

      <section className="grid gap-3 md:grid-cols-2">
        <div className="card text-sm">
          <h2 className="mb-2 font-semibold">Épargne et enveloppes</h2>
          {d.envelopes.length === 0 ? <p className="text-muted">Aucune enveloppe utilisée.</p> : (
            <ul className="space-y-1">{d.envelopes.map((e) => (
              <li key={e.name} className="flex justify-between gap-2"><span>{e.name}</span><span className="tabular">{formatFCFA(e.endBalance)} <span className={e.change < 0 ? "text-neg" : "text-pos"}>({e.change >= 0 ? "+" : ""}{formatFCFA(e.change)})</span></span></li>
            ))}</ul>
          )}
          {d.goals.length > 0 && <p className="mt-2 text-xs text-muted">Objectifs : {d.goals.map((g) => `${g.name} ${g.percent} %`).join(" · ")}</p>}
        </div>
        <div className="card text-sm">
          <h2 className="mb-2 font-semibold">Créances et alertes</h2>
          <p>Reste à recevoir des clients : <strong className="tabular">{formatFCFA(d.receivables.total)}</strong></p>
          <p className={d.receivables.overdueCount ? "text-neg" : "text-muted"}>Paiements en retard : {d.receivables.overdueCount} ({formatFCFA(d.receivables.overdueTotal)})</p>
          {d.budgetsOver.map((b) => <p key={b.name} className="text-neg">Budget « {b.name} » dépassé de {formatFCFA(b.overrun)}</p>)}
          {d.ordersOverBudget.map((o) => <p key={o.title} className="text-neg">Coûts anormaux : « {o.title} » +{formatFCFA(o.variance)}</p>)}
          <p className="mt-1 text-xs text-muted">{d.ordersDelivered} commande(s) livrée(s) dans le mois.</p>
        </div>
      </section>

      <p className="text-xs text-muted"><strong>Méthode :</strong> {d.method}</p>
    </div>
  );
}
