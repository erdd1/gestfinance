import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { formatFCFA } from "@/lib/money";
import { todayIso } from "@/lib/periods";
import { ensureMonthlyReports, type MonthlyReportData } from "@/lib/pilotage/report";

export default async function BilansPage() {
  const { userId } = await requireUser();
  const today = todayIso();
  await ensureMonthlyReports(prisma, userId, today);
  const reports = await prisma.monthlyReport.findMany({ where: { userId }, orderBy: { month: "desc" } });

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div>
        <h1 className="text-xl font-bold">Bilans mensuels</h1>
        <p className="text-sm text-muted">Chaque bilan est généré le 1er du mois pour le mois écoulé, puis notifié.</p>
      </div>
      <Link href={`/bilans/${today.slice(0, 7)}`} className="card block hover:border-brand">
        <p className="font-semibold">Mois en cours (provisoire) →</p>
        <p className="text-sm text-muted">Calculé à la volée, il évolue jusqu&apos;à la fin du mois.</p>
      </Link>
      {reports.length === 0 ? (
        <p className="card text-sm text-muted">Aucun bilan pour l&apos;instant : le premier sera prêt au début du mois prochain.</p>
      ) : (
        <ul className="card divide-y divide-line p-0 sm:p-0" data-testid="reports-list">
          {reports.map((r) => {
            const d = r.data as unknown as MonthlyReportData;
            return (
              <li key={r.id}>
                <Link href={`/bilans/${r.month}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-surface">
                  <span className="font-medium first-letter:uppercase">{d.label}</span>
                  <span className={`tabular text-sm ${d.current.businessResult < 0 ? "text-neg" : "text-pos"}`}>
                    Résultat {formatFCFA(d.current.businessResult)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
